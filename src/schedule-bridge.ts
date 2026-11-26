import type { Context } from '@deepseek-ai/cordis';
import { ScheduleService, scheduleDomain, type Config as ScheduleConfig } from '@deepseek-ai/dsh-schedule';
import '@deepseek-ai/dsh-storage-domain';
import { readFile, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { resolveDshHome } from './shared/utils.ts';

export const name = 'schedule-bridge';
export const inject = ['storageDomain', ...ScheduleService.inject.filter((dep) => dep !== 'storageDomain')];
export const Config = ScheduleService.Config;

export async function applyStagedScheduleDomainRestore(ctx: Context, dataDir?: string): Promise<number> {
  const root = resolve(dataDir || join(resolveDshHome(), 'zeta'));
  const stagePath = join(root, 'backup-staged-schedule.json');
  try {
    const info = await stat(stagePath);
    if (!info.isFile()) return 0;
  } catch {
    return 0;
  }

  let restored = 0;
  try {
    const raw = await readFile(stagePath, 'utf8');
    const items = JSON.parse(raw);
    if (Array.isArray(items) && items.length > 0 && (ctx as { storageDomain?: Context['storageDomain'] }).storageDomain) {
      const domain = await ctx.storageDomain.open(scheduleDomain);
      try {
        const tasks = domain.table('tasks');
        for (const item of items) {
          if (item && typeof item === 'object' && typeof (item as { record?: { id?: unknown } }).record?.id === 'string') {
            const task = item as Parameters<typeof tasks.put>[1];
            await tasks.put(task.record.id, task);
            restored += 1;
          }
        }
      } finally {
        await domain.close();
      }
    }
    await rm(stagePath, { force: true }).catch(() => {});
  } catch (err) {
    ctx.logger?.warn(`[schedule-bridge] 恢复预约任务失败: ${err instanceof Error ? err.message : String(err)}`);
  }
  return restored;
}

export async function apply(ctx: Context, config: ScheduleConfig): Promise<void> {
  await applyStagedScheduleDomainRestore(ctx);
  ctx.plugin(ScheduleService, config);
}
