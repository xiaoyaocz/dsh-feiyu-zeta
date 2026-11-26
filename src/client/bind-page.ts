import React, { useEffect, useState } from 'react';
import {
  BIND_MANUAL_PATH,
  BIND_RECONNECT_PATH,
  BIND_REFRESH_PATH,
  BIND_STATE_PATH,
  BIND_UNBIND_PATH,
  type BindStateWire,
  type QQConnectionStatus,
} from '../shared/bind-protocol.ts';
import { apiJson } from './settings-draft.ts';

const h = React.createElement;

function formatConnectionBadge(conn?: QQConnectionStatus): { cls: string; text: string } {
  if (!conn || conn.status === 'unbound') return { cls: 'dfy-badge dfy-badge-warn', text: '未连接' };
  if (conn.status === 'connected') return { cls: 'dfy-badge dfy-badge-ok', text: '网关已连接' };
  if (conn.status === 'connecting') return { cls: 'dfy-badge dfy-badge-brand', text: '正在连接...' };
  return { cls: 'dfy-badge dfy-badge-warn', text: '连接断开 / 异常' };
}

export function BindPage(props: { onBound?: () => void }) {
  const [state, setState] = useState<BindStateWire>({ phase: 'starting' });
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const loadState = async () => {
    try {
      const next = await apiJson<BindStateWire>(BIND_STATE_PATH);
      setState(next);
      if (next.phase === 'bound') props.onBound?.();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '读取绑定状态失败');
    }
  };

  useEffect(() => {
    void loadState();
    const timer = setInterval(() => {
      void loadState();
    }, 3500);
    return () => clearInterval(timer);
  }, []);

  const refreshQr = async () => {
    setBusy(true);
    setMessage('');
    setErrMsg('');
    try {
      setState(await apiJson<BindStateWire>(BIND_REFRESH_PATH, { method: 'POST', body: {} }));
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '刷新二维码失败');
    } finally {
      setBusy(false);
    }
  };

  const manualSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setMessage('');
    setErrMsg('');
    try {
      const next = await apiJson<BindStateWire>(BIND_MANUAL_PATH, {
        method: 'POST',
        body: { appId, appSecret },
      });
      setState(next);
      if (next.phase === 'bound') {
        setAppSecret('');
        setMessage('已保存并连接 QQ 机器人');
        props.onBound?.();
      } else if (next.phase === 'failed') {
        setErrMsg(next.reason);
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '手动绑定失败');
    } finally {
      setBusy(false);
    }
  };

  const handleReconnect = async () => {
    setBusy(true);
    setMessage('');
    setErrMsg('');
    try {
      const next = await apiJson<BindStateWire>(BIND_RECONNECT_PATH, { method: 'POST', body: {} });
      setState(next);
      setMessage('已发起 QQ 网关重连');
      props.onBound?.();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '重连失败');
    } finally {
      setBusy(false);
    }
  };

  const handleUnbind = async () => {
    setBusy(true);
    setMessage('');
    setErrMsg('');
    try {
      setState(await apiJson<BindStateWire>(BIND_UNBIND_PATH, { method: 'POST', body: {} }));
      setMessage('已解除绑定');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '解绑失败');
    } finally {
      setBusy(false);
    }
  };

  const badge = state.phase === 'bound'
    ? formatConnectionBadge(state.connection)
    : { cls: 'dfy-badge dfy-badge-warn', text: '未绑定' };

  return h(
    'div',
    { className: 'dfy-grid-2' },
    h(
      'div',
      { className: 'dfy-card' },
      h(
        'div',
        { className: 'dfy-card-head' },
        h(
          'div',
          null,
          h('h3', { className: 'dfy-card-title' }, '扫码连接 QQ 机器人'),
          h('p', { className: 'dfy-card-desc' }, '使用手机 QQ 扫描官方授权二维码快速接入'),
        ),
        h('span', { className: badge.cls }, badge.text),
      ),
      state.phase === 'bound'
        ? h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
            h(
              'div',
              { className: 'dfy-between' },
              h('span', { className: 'dfy-hint' }, `当前 AppID：${state.appId} · 已收消息 ${state.connection?.inboundCount ?? 0} 条`),
              h(
                'div',
                { className: 'dfy-row' },
                h(
                  'button',
                  { type: 'button', className: 'dfy-btn dfy-btn-secondary dfy-btn-sm', disabled: busy, onClick: handleReconnect },
                  '重新连接',
                ),
                h(
                  'button',
                  { type: 'button', className: 'dfy-btn dfy-btn-danger dfy-btn-sm', disabled: busy, onClick: handleUnbind },
                  '解除绑定',
                ),
              ),
            ),
            state.connection?.lastError
              ? h('div', { className: 'dfy-toast dfy-toast-err' }, h('span', null, `连接异常：${state.connection.lastError}`))
              : null,
          )
        : h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-start' } },
            h(
              'div',
              { className: 'dfy-row' },
              h(
                'button',
                { type: 'button', className: 'dfy-btn dfy-btn-secondary', disabled: busy, onClick: refreshQr },
                state.phase === 'waiting' ? '刷新二维码' : '生成绑定二维码',
              ),
              h(
                'span',
                { className: 'dfy-hint' },
                state.phase === 'waiting'
                  ? '请打开手机 QQ 扫码确认'
                  : state.phase === 'failed'
                    ? `绑定失败：${state.reason}`
                    : '点击生成二维码后扫码绑定',
              ),
            ),
            state.phase === 'waiting' && state.qrSvg
              ? h('div', {
                  className: 'dfy-qr-box',
                  dangerouslySetInnerHTML: { __html: state.qrSvg },
                })
              : null,
          ),
    ),
    h(
      'form',
      { onSubmit: manualSubmit, className: 'dfy-card' },
      h(
        'div',
        null,
        h('h3', { className: 'dfy-card-title' }, '手动填写凭据'),
        h('p', { className: 'dfy-card-desc' }, '从 QQ 开放平台复制机器人 AppID 与 AppSecret'),
      ),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, 'QQ Bot AppID'),
        h('input', {
          type: 'text',
          className: 'dfy-input',
          placeholder: '例如 102030405',
          value: appId,
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAppId(e.target.value),
        }),
      ),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, 'QQ Bot AppSecret'),
        h('input', {
          type: 'password',
          className: 'dfy-input',
          placeholder: '输入 AppSecret（保存后不会回显明文）',
          value: appSecret,
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAppSecret(e.target.value),
        }),
      ),
      h(
        'div',
        { className: 'dfy-between' },
        h('button', { type: 'submit', className: 'dfy-btn dfy-btn-primary', disabled: busy }, '保存并连接'),
        message ? h('span', { className: 'dfy-hint', style: { color: '#059669' } }, message) : null,
        errMsg ? h('span', { className: 'dfy-hint', style: { color: '#dc2626' } }, errMsg) : null,
      ),
    ),
  );
}
