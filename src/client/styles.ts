import React from 'react';

const h = React.createElement;

const STYLE_TAG_ID = 'dsh-feiyu-zeta/styles.css';

const COMPANION_CSS = `
.dfy-root {
  --dfy-accent: #2563eb;
  --dfy-accent-hover: #1d4ed8;
  max-width: 940px;
  color: var(--dsw-alias-label-primary, #1f2937);
  font-size: 13px;
  line-height: 1.5;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.dfy-root *, .dfy-root *::before, .dfy-root *::after {
  box-sizing: border-box;
}
.dfy-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 16px 20px;
  border-radius: 12px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.85)));
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}
.dfy-hero-main {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}
.dfy-avatar {
  width: 52px;
  height: 52px;
  border-radius: 12px;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--dsw-alias-bg-layer-2, #f1f5f9);
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  color: var(--dfy-accent, #2563eb);
}
.dfy-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.dfy-hero-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.3;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dfy-hero-sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  max-width: 520px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dfy-hero-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dfy-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  padding: 0 2px;
}
.dfy-tabs::-webkit-scrollbar {
  display: none;
}
.dfy-tab {
  appearance: none;
  background: transparent;
  border: 0;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  padding: 9px 12px 10px;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 6px 6px 0 0;
  position: relative;
  transition: color 0.15s ease, background-color 0.15s ease;
}
.dfy-tab:hover {
  color: var(--dsw-alias-label-primary, #111827);
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.04));
}
.dfy-tab[data-active='true'] {
  color: var(--dfy-accent, #2563eb);
  font-weight: 600;
}
.dfy-tab[data-active='true']::after {
  content: '';
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: -1px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--dfy-accent, #2563eb);
}
.dfy-card {
  border-radius: 12px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.9)));
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dfy-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.dfy-card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, #111827);
}
.dfy-card-desc {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
}
.dfy-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 700px) {
  .dfy-grid-2 {
    grid-template-columns: 1fr;
  }
}
.dfy-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.dfy-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary, #374151);
}
.dfy-hint {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
}
.dfy-input,
.dfy-textarea,
.dfy-select {
  width: 100%;
  font: inherit;
  font-size: 13px;
  color: var(--dsw-alias-label-primary, #111827);
  background: var(--dsw-alias-bg-base, #ffffff);
  border: 1px solid var(--dsw-alias-border-l2, #d1d5db);
  border-radius: 8px;
  padding: 8px 11px;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.dfy-textarea {
  resize: vertical;
  min-height: 74px;
  line-height: 1.55;
}
.dfy-input:focus,
.dfy-textarea:focus,
.dfy-select:focus {
  border-color: var(--dfy-accent, #2563eb);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
}
.dfy-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dfy-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.dfy-btn {
  appearance: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  border-radius: 8px;
  padding: 7px 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid transparent;
  text-decoration: none;
  transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease, transform 0.08s ease;
}
.dfy-btn:active:not(:disabled) {
  transform: translateY(0.5px);
}
.dfy-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.dfy-btn-primary {
  background: var(--dfy-accent, #2563eb);
  color: #ffffff;
  border-color: transparent;
}
.dfy-btn-primary:hover:not(:disabled) {
  background: var(--dfy-accent-hover, #1d4ed8);
}
.dfy-btn-secondary {
  background: var(--dsw-alias-bg-layer-2, #f8fafc);
  color: var(--dsw-alias-label-primary, #1f2937);
  border-color: var(--dsw-alias-border-l2, #d1d5db);
}
.dfy-btn-secondary:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.06));
}
.dfy-btn-danger {
  background: rgba(220, 38, 38, 0.08);
  color: #dc2626;
  border-color: rgba(220, 38, 38, 0.25);
}
.dfy-btn-danger:hover:not(:disabled) {
  background: rgba(220, 38, 38, 0.14);
}
.dfy-btn-sm {
  padding: 4px 10px;
  font-size: 12px;
  border-radius: 6px;
}
.dfy-file-label {
  position: relative;
  overflow: hidden;
}
.dfy-file-label input[type='file'] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
  width: 100%;
  height: 100%;
}
.dfy-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2, rgba(15, 23, 42, 0.025));
  border: 1px solid var(--dsw-alias-border-l1, rgba(15, 23, 42, 0.06));
}
.dfy-toggle-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary, #111827);
}
.dfy-toggle-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  margin-top: 2px;
}
.dfy-switch {
  appearance: none;
  position: relative;
  width: 38px;
  height: 22px;
  border-radius: 999px;
  border: 0;
  padding: 0;
  flex-shrink: 0;
  cursor: pointer;
  background: var(--dsw-alias-border-l3, #cbd5e1);
  transition: background-color 0.18s ease;
}
.dfy-switch[aria-checked='true'] {
  background: var(--dfy-accent, #2563eb);
}
.dfy-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
  transition: transform 0.18s ease;
}
.dfy-switch[aria-checked='true']::after {
  transform: translateX(16px);
}
.dfy-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
@media (max-width: 680px) {
  .dfy-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.dfy-stat {
  border-radius: 10px;
  padding: 12px 14px;
  background: var(--dsw-alias-card-fill, var(--dsw-alias-bg-layer-1, #ffffff));
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
}
.dfy-stat-val {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--dsw-alias-label-primary, #111827);
}
.dfy-stat-lbl {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary, #6b7280);
  margin-top: 3px;
}
.dfy-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: var(--dsw-alias-bg-layer-2, #f1f5f9);
  color: var(--dsw-alias-label-secondary, #475569);
  border: 1px solid var(--dsw-alias-border-l1, rgba(15, 23, 42, 0.08));
}
.dfy-badge-ok {
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
  border-color: rgba(16, 185, 129, 0.28);
}
.dfy-badge-warn {
  background: rgba(245, 158, 11, 0.12);
  color: #d97706;
  border-color: rgba(245, 158, 11, 0.28);
}
.dfy-badge-brand {
  background: rgba(37, 99, 235, 0.1);
  color: var(--dfy-accent, #2563eb);
  border-color: rgba(37, 99, 235, 0.24);
}
.dfy-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dfy-list-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2, rgba(15, 23, 42, 0.02));
  border: 1px solid var(--dsw-alias-border-l1, rgba(15, 23, 42, 0.08));
}
.dfy-meme-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
  gap: 10px;
}
.dfy-meme-card {
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  background: var(--dsw-alias-bg-base, #ffffff);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.dfy-meme-card:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
}
.dfy-meme-thumb {
  width: 100%;
  height: 92px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2, #f8fafc);
  object-fit: contain;
}
.dfy-toast {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  border-radius: 9px;
  font-size: 12.5px;
  font-weight: 500;
}
.dfy-toast-ok {
  background: rgba(16, 185, 129, 0.11);
  color: #047857;
  border: 1px solid rgba(16, 185, 129, 0.28);
}
.dfy-toast-err {
  background: rgba(239, 68, 68, 0.1);
  color: #dc2626;
  border: 1px solid rgba(239, 68, 68, 0.28);
}
.dfy-toast .dfy-btn-sm {
  background: transparent;
  color: inherit;
  padding: 2px 6px;
}
.dfy-photo-box {
  width: 128px;
  height: 128px;
  border-radius: 12px;
  border: 1px dashed var(--dsw-alias-border-l3, #cbd5e1);
  background: var(--dsw-alias-bg-layer-2, #f8fafc);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  color: var(--dsw-alias-label-tertiary, #9ca3af);
  font-size: 12px;
  text-align: center;
  padding: 6px;
}
.dfy-photo-box img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 10px;
}
.dfy-qr-box {
  width: 196px;
  height: 196px;
  padding: 10px;
  background: #ffffff;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, #e5e7eb);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.dfy-qr-box svg {
  width: 100% !important;
  height: 100% !important;
  max-width: 100%;
  max-height: 100%;
  display: block;
}
`;

export function ensureCompanionStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`style[data-plugin-css="${STYLE_TAG_ID}"]`)) return;
  const style = document.createElement('style');
  style.dataset.plugin = 'dsh-feiyu-zeta';
  style.dataset.pluginCss = STYLE_TAG_ID;
  style.textContent = COMPANION_CSS;
  document.head.appendChild(style);
}

export function SwitchControl(props: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return h(
    'div',
    { className: 'dfy-toggle-row' },
    h(
      'div',
      null,
      h('div', { className: 'dfy-toggle-title' }, props.title),
      props.description ? h('div', { className: 'dfy-toggle-desc' }, props.description) : null,
    ),
    h('button', {
      type: 'button',
      role: 'switch',
      'aria-checked': props.checked ? 'true' : 'false',
      disabled: props.disabled,
      className: 'dfy-switch',
      onClick: () => props.onChange(!props.checked),
    }),
  );
}

export function BigFishEmblem(props: { size?: number }) {
  const size = props.size ?? 24;
  return h(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.75,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
    },
    h('path', { d: 'M6.5 12c.9-3.7 4-6.2 7.8-6.2 3.2 0 5.7 1.9 7.2 4.9-1.5 3-4 4.9-7.2 4.9-3.8 0-6.9-2.5-7.8-6.2Z' }),
    h('path', { d: 'M6.5 12 2.5 8.5v7L6.5 12Z' }),
    h('circle', { cx: 16.5, cy: 10.7, r: 1, fill: 'currentColor', stroke: 'none' }),
  );
}
