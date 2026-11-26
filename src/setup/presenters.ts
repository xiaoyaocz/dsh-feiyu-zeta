import type { ImQQBotConfig } from '../config.ts';

export function redactPluginConfig(config: ImQQBotConfig): Record<string, unknown> {
  return {
    ...config,
    appSecret: config.appSecret ? '********' : '',
    hasAppSecret: Boolean(config.appSecret?.trim()),
  };
}
