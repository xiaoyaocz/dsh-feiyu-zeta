import type { ToolDefinition } from '@deepseek-ai/dsh-tools';

export type OrdinaryToolCapability = 'query' | 'transform' | 'create';
export type OrdinaryToolCheck = (args: unknown) => string | undefined;

const SENSITIVE_TOOLS = new Set([
  'bash',
  'pwsh',
  'terminal',
  'terminal_write',
  'terminal_kill',
  'jobs',
  'run_code',
  'zeta_settings_update',
  'settings_update',
  'plugin_install',
  'plugin_remove',
  'plugin_enable',
  'plugin_disable',
]);

export function isOrdinaryToolCapability(value: unknown): value is OrdinaryToolCapability {
  return value === 'query' || value === 'transform' || value === 'create';
}

export function isSensitiveTool(name: string): boolean {
  return SENSITIVE_TOOLS.has(name);
}

export class ToolCapabilityRegistry {
  private readonly grants = new WeakMap<
    object,
    { capability: OrdinaryToolCapability; check?: OrdinaryToolCheck }
  >();

  register(
    definition: ToolDefinition,
    capability: OrdinaryToolCapability,
    check?: OrdinaryToolCheck,
  ): () => void {
    if (!definition || typeof definition !== 'object' || typeof definition.name !== 'string') {
      throw new Error('无效的工具定义对象');
    }
    if (!isOrdinaryToolCapability(capability)) {
      throw new Error('普通工具能力类型必须为 query、transform 或 create');
    }
    if (isSensitiveTool(definition.name)) {
      throw new Error(`敏感工具 ${definition.name} 不能声明为普通工具`);
    }
    const entry = { capability, check };
    this.grants.set(definition, entry);
    return () => {
      if (this.grants.get(definition) === entry) {
        this.grants.delete(definition);
      }
    };
  }

  evaluate(
    definition: unknown,
    args: unknown,
  ): { capability: OrdinaryToolCapability; denial?: string } | undefined {
    if (!definition || typeof definition !== 'object') return undefined;
    const entry = this.grants.get(definition);
    if (!entry) return undefined;
    if (!entry.check) return { capability: entry.capability };
    try {
      const denial = entry.check(args);
      if (denial === undefined) return { capability: entry.capability };
      return {
        capability: entry.capability,
        denial: typeof denial === 'string' && denial ? denial : '此动作仍需管理员权限',
      };
    } catch {
      return { capability: entry.capability, denial: '此动作检查失败，已拒绝执行' };
    }
  }
}
