import type { CompanionRuntime } from './core/runtime.ts';

declare module '@deepseek-ai/cordis' {
  interface Context {
    projectZeta: CompanionRuntime;
  }
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'zeta-life': { kind: 'zeta-life'; mode: 'manual'; runId?: string };
    'companion-life': { kind: 'companion-life' };
    'qq-inbound': { kind: 'qq-inbound' };
    'schedule': { kind: 'schedule' };
    'companion-vision': { kind: 'companion-vision' };
    'companion-distill': { kind: 'companion-distill' };
  }
}

export {};
