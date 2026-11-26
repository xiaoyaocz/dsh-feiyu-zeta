import React from 'react';
import type { Context } from '@deepseek-ai/cordis';
import { CompanionPanel } from './companion-panel.ts';
import { BigFishEmblem } from './styles.ts';

const h = React.createElement;

interface SlotsServiceLike {
  inject(slot: string, factory: () => () => void): void;
  register(options: {
    name: string;
    id?: string;
    key?: string;
    order?: number;
    label?: string | (() => string);
  }, component: unknown): () => void;
}

function BigFishIcon(props: { size?: number } = {}) {
  return h(BigFishEmblem, { size: props.size ?? 16 });
}

function MainCompanionView() {
  return h(
    'div',
    {
      style: {
        padding: '24px 32px 48px',
        height: '100%',
        overflowY: 'auto',
        boxSizing: 'border-box',
      },
    },
    h(
      'div',
      { style: { maxWidth: '940px', margin: '0 auto' } },
      h(CompanionPanel),
    ),
  );
}

function DetailSettings(props: { view?: string } = {}) {
  if (props.view === 'summary') {
    return h('span', null, '大肥鱼 · 1.0.2');
  }
  return h(CompanionPanel);
}

export const name = 'dsh-feiyu-zeta';
export const inject = ['slots'];

export function apply(ctx: Context): void {
  const slots = (ctx as unknown as { slots?: SlotsServiceLike }).slots;
  if (!slots?.inject || !slots?.register) return;

  slots.inject('sidebar.panellist', () =>
    slots.register(
      {
        name: 'sidebar.panellist',
        id: 'dsh-feiyu-zeta',
        order: 35,
        label: '大肥鱼',
      },
      BigFishIcon,
    ),
  );

  slots.inject('main', () =>
    slots.register(
      {
        name: 'main',
        key: 'dsh-feiyu-zeta',
      },
      MainCompanionView,
    ),
  );

  slots.inject('plugins.bundle.config', () =>
    slots.register(
      {
        name: 'plugins.bundle.config',
        key: 'dsh-feiyu-zeta',
      },
      DetailSettings,
    ),
  );

  slots.inject('settings.section', () =>
    slots.register(
      {
        name: 'settings.section',
        id: 'dsh-feiyu-zeta',
        order: 25,
        label: '大肥鱼',
      },
      CompanionPanel,
    ),
  );

  slots.inject('settings.plugins.tab', () =>
    slots.register(
      {
        name: 'settings.plugins.tab',
        id: 'dsh-feiyu-zeta',
        order: 20,
        label: '大肥鱼',
      },
      CompanionPanel,
    ),
  );
}
