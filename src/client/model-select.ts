import React from 'react';

const h = React.createElement;

export interface ReasoningEffortOptionItem {
  id: string;
  name: string;
  description?: string;
}

export interface ModelOptionItem {
  provider: string;
  id: string;
  name?: string;
  inputModalities?: readonly string[];
  reasoning?: {
    efforts: readonly ReasoningEffortOptionItem[];
    defaultEffort?: string;
  };
  reasoningKnown?: boolean;
}

const FALLBACK_EFFORTS: readonly ReasoningEffortOptionItem[] = [
  { id: 'none', name: '关闭 (none)' },
  { id: 'minimal', name: '极低 (minimal)' },
  { id: 'low', name: '低 (low)' },
  { id: 'medium', name: '中 (medium)' },
  { id: 'high', name: '高 (high)' },
  { id: 'xhigh', name: '极高 (xhigh)' },
  { id: 'max', name: '最高 (max)' },
];

export function ModelSelect(props: {
  label: string;
  hint?: string;
  provider: string;
  model: string;
  models: ModelOptionItem[];
  defaultModel?: { provider: string; model: string; reasoningEffort?: string };
  autoLabel?: string;
  imageOnlyHint?: boolean;
  disabled?: boolean;
  onChange: (provider: string, model: string) => void;
  onReasoningEffortChange?: (effort: string) => void;
  currentReasoningEffort?: string;
}) {
  const currentVal = props.provider && props.model ? `${props.provider}:${props.model}` : '';
  const grouped = new Map<string, ModelOptionItem[]>();
  const knownKeys = new Set<string>();

  for (const m of props.models) {
    const key = `${m.provider}:${m.id}`;
    knownKeys.add(key);
    const list = grouped.get(m.provider) ?? [];
    list.push(m);
    grouped.set(m.provider, list);
  }

  const defaultText = props.autoLabel
    || (props.defaultModel
      ? `自动选择（当前默认：${props.defaultModel.provider}:${props.defaultModel.model}）`
      : '自动选择（跟随宿主默认模型）');

  const reconcileEffort = (nextProvider: string, nextModel: string) => {
    if (!props.onReasoningEffortChange || !props.currentReasoningEffort) return;
    const effProvider = nextProvider || props.defaultModel?.provider || '';
    const effModel = nextModel || props.defaultModel?.model || '';
    if (!effProvider || !effModel) return;
    const found = props.models.find((m) => m.provider === effProvider && m.id === effModel);
    if (found?.reasoningKnown && !found.reasoning?.efforts.some((e) => e.id === props.currentReasoningEffort)) {
      props.onReasoningEffortChange('');
    }
  };

  const handleSelect = (val: string) => {
    if (!val) {
      props.onChange('', '');
      reconcileEffort('', '');
      return;
    }
    const idx = val.indexOf(':');
    if (idx < 0) {
      props.onChange('', val.trim());
      reconcileEffort('', val.trim());
    } else {
      const p = val.slice(0, idx).trim();
      const m = val.slice(idx + 1).trim();
      props.onChange(p, m);
      reconcileEffort(p, m);
    }
  };

  return h(
    'div',
    { className: 'dfy-field' },
    h('label', { className: 'dfy-label' }, props.label),
    h(
      'select',
      {
        className: 'dfy-select',
        value: currentVal,
        disabled: props.disabled,
        onChange: (e: React.ChangeEvent<HTMLSelectElement>) => handleSelect(e.target.value),
      },
      h('option', { value: '' }, defaultText),
      currentVal && !knownKeys.has(currentVal)
        ? h('option', { value: currentVal }, `${currentVal}（当前已配）`)
        : null,
      [...grouped.entries()].map(([providerName, items]) =>
        h(
          'optgroup',
          { key: providerName, label: providerName },
          items.map((m) => {
            const key = `${m.provider}:${m.id}`;
            const title = m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id;
            const badge = props.imageOnlyHint && m.inputModalities?.includes('image') ? ' [支持看图]' : '';
            return h('option', { key, value: key }, `${title}${badge}`);
          }),
        ),
      ),
    ),
    props.models.length === 0
      ? h('input', {
          type: 'text',
          className: 'dfy-input',
          placeholder: '暂未发现宿主模型列表，可手动填 provider:modelId（留空则自动）',
          value: currentVal,
          disabled: props.disabled,
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => handleSelect(e.target.value),
        })
      : null,
    props.hint ? h('span', { className: 'dfy-hint' }, props.hint) : null,
  );
}

export function ReasoningEffortSelect(props: {
  label?: string;
  provider: string;
  model: string;
  reasoningEffort: string;
  models: ModelOptionItem[];
  defaultModel?: { provider: string; model: string; reasoningEffort?: string };
  disabled?: boolean;
  onChange: (effort: string) => void;
}) {
  const effectiveProvider = props.provider?.trim() || props.defaultModel?.provider || '';
  const effectiveModel = props.model?.trim() || props.defaultModel?.model || '';
  const matched = effectiveProvider && effectiveModel
    ? props.models.find((m) => m.provider === effectiveProvider && m.id === effectiveModel)
    : undefined;

  const known = matched?.reasoningKnown === true;
  const efforts = matched?.reasoning?.efforts ?? [];
  const supportsSelection = !known || efforts.length > 0;
  const current = props.reasoningEffort?.trim() || '';

  const optionList = known ? efforts : FALLBACK_EFFORTS;
  const hasCurrent = !current || optionList.some((e) => e.id === current);

  const defaultHint = matched?.reasoning?.defaultEffort
    ? `默认（模型默认：${matched.reasoning.defaultEffort}）`
    : props.defaultModel?.reasoningEffort && !props.provider && !props.model
      ? `默认（跟随宿主：${props.defaultModel.reasoningEffort}）`
      : '默认（跟随模型默认）';

  return h(
    'div',
    { className: 'dfy-field' },
    h('label', { className: 'dfy-label' }, props.label || '思考等级'),
    h(
      'select',
      {
        className: 'dfy-select',
        value: current,
        disabled: props.disabled || (!supportsSelection && !current),
        onChange: (e: React.ChangeEvent<HTMLSelectElement>) => props.onChange(e.target.value),
      },
      h(
        'option',
        { value: '' },
        known && !efforts.length ? '当前模型不支持调节思考等级（默认）' : defaultHint,
      ),
      !hasCurrent ? h('option', { value: current }, `${current}（当前已配）`) : null,
      supportsSelection
        ? optionList.map((e) =>
            h(
              'option',
              { key: e.id, value: e.id },
              e.description ? `${e.name || e.id} — ${e.description}` : (e.name && e.name !== e.id ? `${e.name} (${e.id})` : e.id),
            ),
          )
        : null,
    ),
    !known
      ? h('span', { className: 'dfy-hint' }, '未获取该模型的原生思考档位列表；如选择不支持的等级，发送时会自动回退默认')
      : efforts.length > 0
        ? h('span', { className: 'dfy-hint' }, `已按 ${effectiveProvider}:${effectiveModel} 的原生档位展示`)
        : h('span', { className: 'dfy-hint' }, `${effectiveProvider}:${effectiveModel} 未声明可调节思考等级`),
  );
}
