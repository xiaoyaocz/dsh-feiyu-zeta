import React from 'react';

const h = React.createElement;

export interface ModelOptionItem {
  provider: string;
  id: string;
  name?: string;
  inputModalities?: readonly string[];
}

export function ModelSelect(props: {
  label: string;
  hint?: string;
  provider: string;
  model: string;
  models: ModelOptionItem[];
  defaultModel?: { provider: string; model: string };
  autoLabel?: string;
  imageOnlyHint?: boolean;
  disabled?: boolean;
  onChange: (provider: string, model: string) => void;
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

  const handleSelect = (val: string) => {
    if (!val) {
      props.onChange('', '');
      return;
    }
    const idx = val.indexOf(':');
    if (idx < 0) {
      props.onChange('', val.trim());
    } else {
      props.onChange(val.slice(0, idx).trim(), val.slice(idx + 1).trim());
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
