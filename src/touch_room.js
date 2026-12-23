import { order, effectivePreset } from './touch_profile.js';
import { t } from './menu_text.js';

// One small game-level announcement per join or setting change. The relay's
// sender id owns the badge. Only the current host can announce the room cap.
export function touchRoom(g, p) {
  const net = g.net,
    peers = new Map();
  let cap = 'pro',
    authoritySocket = null,
    authorityHost = 0;
  const local = () =>
    g.touchMode
      ? effectivePreset(
          p.preset,
          net.room
            ? net.host
              ? p.cap
              : authoritySocket === net.ws && authorityHost === net.hostId
                ? cap
                : 'pro'
            : 'assisted'
        )
      : 'mouse';
  function badge(cell, value) {
    if (!cell) return;
    if (value && value !== 'mouse') {
      cell.dataset.touchPreset = value[0].toUpperCase();
      cell.title = t('ts.badge', { preset: t('ts.' + value) });
    } else {
      delete cell.dataset.touchPreset;
      cell.removeAttribute('title');
    }
  }
  function badges() {
    badge(document.querySelector('#top .you .nm b'), local());
    badge(document.getElementById('foeName'), net.room ? peers.get(net.other) : null);
    for (const row of document.querySelectorAll('#tmBoard tr[data-id]')) {
      const id = Number(row.dataset.id);
      badge(row.firstElementChild, id === g.myId ? local() : peers.get(id));
    }
  }
  queueMicrotask(() => {
    badges();
    const board = document.getElementById('tmBoard');
    if (board) new MutationObserver(badges).observe(board, { childList: true, subtree: true });
  });
  function announce() {
    if (net.peer) net.send({ t: 'touchPreset', preset: local(), cap: net.host ? p.cap : undefined });
    badges();
  }
  const status = net.onstatus;
  function receive(d, f) {
    const first = !peers.has(f);
    peers.set(f, d.preset);
    if (
      f === net.hostId &&
      order.includes(d.cap) &&
      (cap !== d.cap || authoritySocket !== net.ws || authorityHost !== f)
    ) {
      authoritySocket = net.ws;
      authorityHost = f;
      cap = d.cap;
      announce();
    } else if (first) announce();
    badges();
  }
  net.onstatus = (s, info) => {
    status(s, info);
    if (s === 'closed') {
      peers.clear();
      cap = 'pro';
    }
    if (s === 'left') peers.delete(info);
    if (s === 'closed' || s === 'left') badges();
    if (s === 'peer' || s === 'roster') announce();
  };
  return { local, announce, receive };
}
