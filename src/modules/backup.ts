import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import type { CompanionRuntime } from '../core/runtime.ts';
import { withinPath } from '../shared/utils.ts';
import { BACKUP_FORMAT, inspectEncryptedBackup, openEncryptedBackup, sealEncryptedBackup, type BackupEntry, type BackupInspectResult } from './backup-archive.ts';
import { stageStagedScheduleRestore } from './backup-config.ts';
import { collectSessionFiles, restoreSessionFiles } from './backup-sessions.ts';

async function collectDirEntries(rootDir: string, archivePrefix: string): Promise<BackupEntry[]> {
  const entries: BackupEntry[] = [];
  async function walk(dir: string): Promise<void> {
    let items;
    try {
      items = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      const full = join(dir, item.name);
      if (item.isDirectory()) {
        await walk(full);
      } else if (item.isFile()) {
        const info = await stat(full).catch(() => undefined);
        if (!info || info.size > 32 * 1024 * 1024) continue;
        const rel = relative(rootDir, full).replaceAll('\\', '/');
        entries.push({
          name: `${archivePrefix}/${rel}`,
          data: new Uint8Array(await readFile(full)),
        });
      }
    }
  }
  await walk(rootDir);
  return entries;
}

export class BackupCoordinator {
  constructor(private readonly runtime: CompanionRuntime) {}

  async exportBackup(passphrase: string): Promise<{ bytes: Uint8Array; fileName: string; entryCount: number }> {
    return this.runtime.withMaintenance(async () => {
      const stateSnap = await this.runtime.state.snapshot();
      const tmpDir = join(this.runtime.dataDir, '.backup-tmp');
      await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      await mkdir(tmpDir, { recursive: true });

      const entries: BackupEntry[] = [];
      try {
        // 1. State snapshot
        entries.push({
          name: 'state/snapshot.json',
          data: Buffer.from(JSON.stringify(stateSnap, null, 2), 'utf8'),
        });

        // 2. Consistent SQLite memory snapshot (VACUUM INTO)
        const dbSnapPath = join(tmpDir, 'companion.db');
        this.runtime.memory.exportSnapshot(dbSnapPath);
        entries.push({
          name: 'memory/companion.db',
          data: new Uint8Array(await readFile(dbSnapPath)),
        });

        // 3. Persona photo, shared memes, images, artifacts, deployments
        entries.push(...(await collectDirEntries(join(this.runtime.dataDir, 'persona'), 'persona')));
        entries.push(...(await collectDirEntries(join(this.runtime.dataDir, 'memes', 'shared'), 'memes-shared')));
        entries.push(...(await collectDirEntries(join(this.runtime.dataDir, 'images'), 'images')));

        try {
          const depRaw = await readFile(join(this.runtime.dataDir, 'deployments.json'));
          entries.push({ name: 'state/deployments.json', data: new Uint8Array(depRaw) });
        } catch {
          // Optional
        }

        // 4. Related DSH sessions (life + bound conversations)
        const sessionIds = new Set<string>();
        if (this.runtime.state.life.sessionId) sessionIds.add(this.runtime.state.life.sessionId);
        for (const b of this.runtime.state.bindings()) {
          if (b.sessionId) sessionIds.add(b.sessionId);
        }
        const sessionFiles = await collectSessionFiles(sessionIds);
        for (const sf of sessionFiles) {
          entries.push({ name: sf.archivePath, data: sf.data });
        }

        // 5. Schedule tasks catalog (staged if restored)
        try {
          const schedule = (this.runtime.ctx.get as (name: string) => unknown)('schedule') as
            | { catalog?(): Promise<unknown[]> }
            | undefined;
          if (schedule?.catalog) {
            const items = await schedule.catalog();
            entries.push({
              name: 'state/schedule-catalog.json',
              data: Buffer.from(JSON.stringify(items, null, 2), 'utf8'),
            });
          }
        } catch {
          // Optional schedule catalog
        }

        // 6. Manifest
        const memStats = this.runtime.memory.stats();
        const manifest = {
          format: BACKUP_FORMAT,
          createdAt: Date.now(),
          companionName: this.runtime.state.identity.name,
          appId: this.runtime.appId,
          memoryStats: memStats,
          entryCount: entries.length + 1,
        };
        entries.push({
          name: 'manifest.json',
          data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
        });

        const sealed = await sealEncryptedBackup(entries, passphrase);
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        return {
          bytes: sealed,
          fileName: `feiyu-companion-${stamp}.zeta2`,
          entryCount: entries.length,
        };
      } finally {
        await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    });
  }

  async inspectBackup(bytes: Uint8Array, passphrase: string): Promise<BackupInspectResult> {
    return inspectEncryptedBackup(bytes, passphrase);
  }

  async restoreBackup(bytes: Uint8Array, passphrase: string): Promise<{ restoredEntries: number; requiresRestart: true }> {
    const entriesMap = await openEncryptedBackup(bytes, passphrase);
    const manifestRaw = entriesMap.get('manifest.json')?.toString('utf8');
    const manifest = manifestRaw ? (JSON.parse(manifestRaw) as { format?: string }) : undefined;
    if (manifest?.format !== BACKUP_FORMAT) {
      throw new Error(`不兼容的备份格式 (${manifest?.format || 'unknown'})`);
    }

    return this.runtime.withMaintenance(async () => {
      // 1. State snapshot
      const snapBuf = entriesMap.get('state/snapshot.json');
      if (snapBuf) {
        const snap = JSON.parse(snapBuf.toString('utf8'));
        await this.runtime.state.restoreSnapshot(snap);
      }

      // 2. Replace SQLite DB (close live engine first, write companion.db, clear wal/shm)
      const dbBuf = entriesMap.get('memory/companion.db');
      if (dbBuf) {
        this.runtime.memory.close();
        const memDir = join(this.runtime.dataDir, 'memory');
        await mkdir(memDir, { recursive: true });
        await rm(join(memDir, 'companion.db-wal'), { force: true }).catch(() => {});
        await rm(join(memDir, 'companion.db-shm'), { force: true }).catch(() => {});
        await writeFile(join(memDir, 'companion.db'), dbBuf);
      }

      // 3. Persona / shared memes / images
      const folderMappings: Array<[string, string]> = [
        ['persona/', join(this.runtime.dataDir, 'persona')],
        ['memes-shared/', join(this.runtime.dataDir, 'memes', 'shared')],
        ['images/', join(this.runtime.dataDir, 'images')],
      ];
      for (const [prefix, targetRoot] of folderMappings) {
        const subset = [...entriesMap.entries()].filter(([k]) => k.startsWith(prefix));
        if (!subset.length) continue;
        await rm(targetRoot, { recursive: true, force: true }).catch(() => {});
        await mkdir(targetRoot, { recursive: true });
        for (const [key, data] of subset) {
          const rel = key.slice(prefix.length);
          const dest = resolve(targetRoot, rel);
          if (!withinPath(dest, targetRoot)) continue;
          await mkdir(resolve(dest, '..'), { recursive: true });
          await writeFile(dest, data);
        }
      }

      const depBuf = entriesMap.get('state/deployments.json');
      if (depBuf) {
        await writeFile(join(this.runtime.dataDir, 'deployments.json'), depBuf);
      }

      // 4. Session files & schedule restore
      const sessions = [...entriesMap.entries()]
        .filter(([k]) => k.startsWith('sessions/'))
        .map(([archivePath, data]) => ({ archivePath, data: new Uint8Array(data) }));
      if (sessions.length) {
        await restoreSessionFiles(sessions);
      }

      const schedBuf = entriesMap.get('state/schedule-catalog.json');
      if (schedBuf) {
        const tasks = JSON.parse(schedBuf.toString('utf8')) as Array<Record<string, unknown>>;
        const stagedTasks = Array.isArray(tasks)
          ? tasks.filter((t) => t && t.status === 'active').map((t) => ({ record: t, status: 'active' }))
          : [];
        if (stagedTasks.length) {
          await stageStagedScheduleRestore(Buffer.from(JSON.stringify(stagedTasks), 'utf8'), this.runtime.dataDir);
        }
      }

      // Ensure dataDir stays readable via state
      await this.runtime.state.setMigration({
        backupId: randomUUID(),
        backupDigest: '',
        status: 'complete',
        dataRoot: this.runtime.dataDir,
        workspaceRoot: process.cwd(),
        restartRequired: true,
        qqPaused: true,
        activationPending: true,
        pathMappings: {},
        pendingSchedules: [],
        groupBuffers: [],
      }).catch(() => {});

      return {
        restoredEntries: entriesMap.size,
        requiresRestart: true as const,
      };
    }, true);
  }
}
