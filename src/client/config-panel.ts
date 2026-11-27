import React, { useEffect, useState } from 'react';
import { BIND_CONFIG_PATH } from '../shared/bind-protocol.ts';
import { ModelSelect, ReasoningEffortSelect, type ModelOptionItem } from './model-select.ts';
import { apiJson } from './settings-draft.ts';
import { SwitchControl } from './styles.ts';

const h = React.createElement;

interface PluginConfigState {
  requireMention: boolean;
  multiBubble: boolean;
  streaming: boolean;
  historyLimit: number;
  provider?: string;
  model?: string;
  reasoningEffort?: string;
  preset?: string;
  groupPrompt?: string;
  directPrompt?: string;
  access: {
    c2cMode: 'open' | 'allowlist' | 'disabled';
    c2cAllow: string[];
    groupMode: 'open' | 'allowlist' | 'disabled';
    groupAllow: string[];
  };
  vision: {
    enabled: boolean;
    provider: string;
    model: string;
  };
  media: {
    enabled: boolean;
    maxMB: number;
  };
}

export function ConfigPanel(props: {
  models?: ModelOptionItem[];
  defaultModel?: { provider: string; model: string; reasoningEffort?: string };
  presets?: Array<{ id: string; name?: string }>;
}) {
  const [cfg, setCfg] = useState<PluginConfigState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    void apiJson<PluginConfigState>(BIND_CONFIG_PATH)
      .then(setCfg)
      .catch((e) => setErr(e instanceof Error ? e.message : '读取插件配置失败'));
  }, []);

  if (!cfg) {
    return h('div', { className: 'dfy-card' }, h('span', { className: 'dfy-hint' }, err || '正在加载 QQ 运行配置...'));
  }

  const savePatch = async (nextCfg: PluginConfigState, successText?: string) => {
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiJson<{ ok: boolean; persisted: boolean; config: PluginConfigState }>(BIND_CONFIG_PATH, {
        method: 'PATCH',
        body: nextCfg,
      });
      setCfg(res.config);
      setMsg(
        successText ||
          (res.persisted ? '配置已保存并持久化到当前 Profile' : '运行配置已立即生效（内存热更新）'),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const hasDisabledScope = cfg.access.c2cMode === 'disabled' || cfg.access.groupMode === 'disabled';

  return h(
    'div',
    { className: 'dfy-card' },
    h(
      'div',
      { className: 'dfy-card-head' },
      h(
        'div',
        null,
        h('h3', { className: 'dfy-card-title' }, 'QQ 对话、访问控制与识图模型'),
        h('p', { className: 'dfy-card-desc' }, '配置群聊旁听习惯、多气泡节奏、主模型与辅助视觉模型'),
      ),
    ),
    hasDisabledScope
      ? h(
          'div',
          { className: 'dfy-toast dfy-toast-err' },
          h(
            'span',
            null,
            `当前访问策略已禁用${cfg.access.c2cMode === 'disabled' ? '私聊' : ''}${cfg.access.c2cMode === 'disabled' && cfg.access.groupMode === 'disabled' ? '与' : ''}${cfg.access.groupMode === 'disabled' ? '群聊' : ''}，机器人将不会回复相应消息。`,
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary dfy-btn-sm',
              disabled: busy,
              onClick: () => {
                const updated: PluginConfigState = {
                  ...cfg,
                  access: { ...cfg.access, c2cMode: 'open', groupMode: 'open' },
                };
                setCfg(updated);
                void savePatch(updated, '已开启私聊与群聊接收消息');
              },
            },
            '一键开启私聊和群聊',
          ),
        )
      : null,
    h(SwitchControl, {
      title: '群聊仅在 @大肥鱼 时回复',
      description: '开启后强制仅 @ 才响应（仍会静默记录群聊上下文）；关闭后按群聊触发策略（默认由大肥鱼按日常小习惯自主判断是否接话）运行',
      checked: cfg.requireMention,
      onChange: (checked) => setCfg({ ...cfg, requireMention: checked }),
    }),
    h(SwitchControl, {
      title: '自然多气泡分句',
      description: '回复中含 ||| 分隔符时，拆分成多条连贯短气泡依次发送（代码框不受影响）',
      checked: cfg.multiBubble,
      onChange: (checked) => setCfg({ ...cfg, multiBubble: checked }),
    }),
    h(SwitchControl, {
      title: '私聊开启流式推送',
      description: '开启后私聊逐步流式输出；关闭时则使用多气泡自然节奏分句发送',
      checked: cfg.streaming,
      onChange: (checked) => setCfg({ ...cfg, streaming: checked }),
    }),
    h(
      'div',
      { className: 'dfy-grid-2' },
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, '私聊访问策略'),
        h(
          'select',
          {
            className: 'dfy-select',
            value: cfg.access.c2cMode,
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
              setCfg({ ...cfg, access: { ...cfg.access, c2cMode: e.target.value as 'open' | 'allowlist' | 'disabled' } }),
          },
          h('option', { value: 'open' }, '允许所有人 (open)'),
          h('option', { value: 'allowlist' }, '仅白名单 (allowlist)'),
          h('option', { value: 'disabled' }, '禁用私聊 (disabled)'),
        ),
      ),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, '群聊访问策略'),
        h(
          'select',
          {
            className: 'dfy-select',
            value: cfg.access.groupMode,
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
              setCfg({ ...cfg, access: { ...cfg.access, groupMode: e.target.value as 'open' | 'allowlist' | 'disabled' } }),
          },
          h('option', { value: 'open' }, '允许所有群 (open)'),
          h('option', { value: 'allowlist' }, '仅白名单群 (allowlist)'),
          h('option', { value: 'disabled' }, '禁用群聊 (disabled)'),
        ),
      ),
      cfg.access.c2cMode === 'allowlist'
        ? h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '私聊白名单 OpenID（每行一个）'),
            h('textarea', {
              rows: 3,
              className: 'dfy-textarea',
              value: cfg.access.c2cAllow.join('\n'),
              onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setCfg({
                  ...cfg,
                  access: { ...cfg.access, c2cAllow: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) },
                }),
            }),
          )
        : null,
      cfg.access.groupMode === 'allowlist'
        ? h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '群聊白名单 Group OpenID（每行一个）'),
            h('textarea', {
              rows: 3,
              className: 'dfy-textarea',
              value: cfg.access.groupAllow.join('\n'),
              onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setCfg({
                  ...cfg,
                  access: { ...cfg.access, groupAllow: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) },
                }),
            }),
          )
        : null,
      h(ModelSelect, {
        label: 'QQ 主对话模型',
        provider: cfg.provider || '',
        model: cfg.model || '',
        models: props.models ?? [],
        defaultModel: props.defaultModel,
        currentReasoningEffort: cfg.reasoningEffort || '',
        onReasoningEffortChange: (effort) => setCfg((prev) => (prev ? { ...prev, reasoningEffort: effort } : prev)),
        onChange: (provider, model) => setCfg((prev) => (prev ? { ...prev, provider, model } : prev)),
      }),
      h(ReasoningEffortSelect, {
        label: 'QQ 主对话思考等级',
        provider: cfg.provider || '',
        model: cfg.model || '',
        reasoningEffort: cfg.reasoningEffort || '',
        models: props.models ?? [],
        defaultModel: props.defaultModel,
        onChange: (effort) => setCfg((prev) => (prev ? { ...prev, reasoningEffort: effort } : prev)),
      }),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, 'Agent 预设'),
        h(
          'select',
          {
            className: 'dfy-select',
            value: cfg.preset || '',
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setCfg({ ...cfg, preset: e.target.value }),
          },
          h('option', { value: '' }, '自动（跟随宿主默认预设）'),
          cfg.preset && !(props.presets ?? []).some((p) => p.id === cfg.preset)
            ? h('option', { value: cfg.preset }, `${cfg.preset}（当前）`)
            : null,
          (props.presets ?? []).map((p) =>
            h('option', { key: p.id, value: p.id }, p.name && p.name !== p.id ? `${p.name} (${p.id})` : p.id),
          ),
        ),
      ),
    ),
    h(SwitchControl, {
      title: '启用辅助视觉识图模型',
      description: '当主对话模型不支持直接看图时，自动调用视觉模型查看 QQ 图片',
      checked: cfg.vision.enabled,
      onChange: (checked) => setCfg({ ...cfg, vision: { ...cfg.vision, enabled: checked } }),
    }),
    h(ModelSelect, {
      label: '辅助识图模型',
      provider: cfg.vision.provider || '',
      model: cfg.vision.model || '',
      models: props.models ?? [],
      autoLabel: '自动选择支持看图的模型（留空自动发现）',
      imageOnlyHint: true,
      onChange: (provider, model) => setCfg({ ...cfg, vision: { ...cfg.vision, provider, model } }),
    }),
    h(
      'div',
      { className: 'dfy-between' },
      h(
        'button',
        { type: 'button', className: 'dfy-btn dfy-btn-primary', disabled: busy, onClick: () => void savePatch(cfg) },
        '保存 QQ 策略配置',
      ),
      msg ? h('span', { className: 'dfy-hint', style: { color: '#059669' } }, msg) : null,
      err ? h('span', { className: 'dfy-hint', style: { color: '#dc2626' } }, err) : null,
    ),
  );
}
