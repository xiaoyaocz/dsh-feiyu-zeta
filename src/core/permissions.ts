import { isOrdinaryToolCapability, isSensitiveTool, type OrdinaryToolCapability } from './tool-capabilities.ts';

export interface RequestSource {
  senderId: string;
  messageId: string;
  text: string;
}

export interface RequestAuthority {
  appId: string;
  sources: readonly RequestSource[];
  administrator: boolean;
  senderId?: string;
}

export function requestAuthority(
  appId: string,
  sources: readonly RequestSource[],
  administrators: readonly string[],
): RequestAuthority {
  const saved = sources.map((source) => Object.freeze({ ...source }));
  const senderId = saved[0]?.senderId;
  const administrator =
    !!senderId &&
    administrators.includes(senderId) &&
    saved.every((source) => source.senderId === senderId);
  return Object.freeze({
    appId,
    sources: Object.freeze(saved),
    administrator,
    ...(senderId ? { senderId } : {}),
  });
}

export interface SplitRequestBatchesOptions {
  mergeMixed?: boolean;
}

/** Keep ordinary group messages batched while optionally merging mixed admin/member bursts or isolating each administrator. */
export function splitRequestBatches<T>(
  items: readonly T[],
  senderFor: (item: T) => string,
  isAdministrator: (senderId: string) => boolean,
  options?: SplitRequestBatchesOptions,
): T[][] {
  if (!items.length) return [];
  if (options?.mergeMixed) {
    return [[...items]];
  }
  const batches: T[][] = [];
  let previousAdministrator: string | undefined;
  for (const item of items) {
    const senderId = senderFor(item);
    const administrator = isAdministrator(senderId) ? senderId : undefined;
    if (!batches.length || administrator !== previousAdministrator) batches.push([]);
    batches[batches.length - 1]!.push(item);
    previousAdministrator = administrator;
  }
  return batches;
}

const BUSINESS_TOOLS = new Set([
  'memory_recall',
  'memory_remember',
  'memory_forget',
  'person_update',
  'identity_get',
  'identity_update',
  'mood_set',
  'chat_skip',
  'qq_send',
  'qq_conversations',
  'qq_read_chat',
  'qq_read_forward',
  'qq_send_file',
  'meme_search',
  'meme_send',
  'meme_learn',
  'meme_update',
  'voice_speak',
  'voice_list',
  'voice_send',
  'persona_photo_get',
  'image_generate',
  'image_status',
  'browser_run',
  'browser_close',
  'deploy_page',
  'deploy_status',
  'deploy_delete',
  'life_update',
  'life_plan_next',
  'settings_get',
  'inspect_image',
  'ask_user_question',
]);

const OUTGOING_TOOLS = new Set([
  'qq_send',
  'meme_send',
  'qq_send_file',
  'ask_user_question',
  'voice_send',
]);

const EXPLORATION_TOOLS = new Set(['web_search', 'web_fetch', 'read_image']);

const LIFE_PROTECTED_TOOLS = new Set([
  'zeta_settings_update',
  'settings_update',
  'plugin_install',
  'plugin_remove',
  'plugin_enable',
  'plugin_disable',
]);

const TASK_TOOLS = new Set([
  'read',
  'glob',
  'grep',
  'write',
  'edit',
  'working_directory',
  'todo_write',
  'get_goal',
  'create_goal',
  'update_goal',
  'skill',
  'load_workspace_dependencies',
  'subagent',
  'subagent_fork',
  'list_agents',
  'list_subagent_models',
  'send_message',
  'interrupt_agent',
]);

export function toolDenial(
  name: string,
  authority: RequestAuthority | undefined,
  groupSkipped = false,
  actor: 'qq' | 'life' = 'qq',
  reviewedCapability?: OrdinaryToolCapability,
  options?: { lifeFullAccess?: boolean },
): string | undefined {
  if (groupSkipped && (OUTGOING_TOOLS.has(name) || name === 'voice_speak')) {
    return '本轮群聊已决定保持沉默（chat_skip），不再发送 QQ 消息。';
  }
  if (actor === 'life' && options?.lifeFullAccess) {
    if (LIFE_PROTECTED_TOOLS.has(name)) {
      return '自主生活不能直接修改敏感系统或插件配置，也不能安装或卸载插件。';
    }
    return undefined;
  }
  const reviewed = isOrdinaryToolCapability(reviewedCapability) && !isSensitiveTool(name);
  if (!BUSINESS_TOOLS.has(name) && !EXPLORATION_TOOLS.has(name) && !TASK_TOOLS.has(name) && !reviewed) {
    if (actor === 'life') {
      return '自主生活没有宿主管理权限，不能修改系统配置、插件、凭据或执行宿主命令。';
    }
    if (!authority?.administrator) {
      return '此操作仅允许配置名单内的管理员发起；当前消息发送者没有管理员权限。';
    }
  }
  return undefined;
}
