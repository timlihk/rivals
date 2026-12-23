// Settings > Controls key-rebinding UI: grouped action list, click-to-rebind keyboard + mouse (0..4),
// live conflict/swap/refuse feedback, single-action reset and Reset all.
import { KEYBIND_CONFIG, KEYBIND_GROUPS, KEYBIND_ACTIONS, DEFAULT_BINDINGS } from './config_keybind.js';
import { rebindAction, resetAction, resetAllBindings, isModified } from './keybind_table.js';
import { kt, formatKey } from './keybind_text.js';
import { injectKeybindCss } from './keybind_css.js';

function el(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

export function mountKeybindSettings(game, host, opts = {}) {
  const doc = opts.doc || (host && host.ownerDocument) || (typeof document !== 'undefined' ? document : null);
  const win = opts.win || (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
  if (!doc || !host) return { sync() {}, cancel() {} };
  injectKeybindCss(doc);

  const panel = el(doc, 'section', 'kb-panel desktop-only');
  panel.id = 'keybindPanel';
  panel.setAttribute('aria-label', kt('keybindingsTitle'));

  const head = el(doc, 'div', 'kb-head');
  const title = el(doc, 'h3', 'kb-title', kt('keybindingsTitle'));
  const resetAllBtn = el(doc, 'button', 'kb-reset-all', kt('resetAll'));
  resetAllBtn.type = 'button';
  resetAllBtn.id = 'kbResetAll';
  head.append(title, resetAllBtn);

  const statusBar = el(doc, 'div', 'kb-status');
  statusBar.setAttribute('role', 'status');
  statusBar.setAttribute('aria-live', 'polite');
  statusBar.hidden = true;
  const statusText = el(doc, 'span', 'kb-status-txt', '');
  const cancelBtn = el(doc, 'button', 'kb-cancel', kt('cancel'));
  cancelBtn.type = 'button';
  cancelBtn.hidden = true;
  statusBar.append(statusText, cancelBtn);

  const groupsEl = el(doc, 'div', 'kb-groups');
  const btnById = new Map();
  const rstById = new Map();

  for (const grp of KEYBIND_GROUPS) {
    const gEl = el(doc, 'div', 'kb-group');
    gEl.appendChild(el(doc, 'h4', 'kb-gtitle', kt(grp.titleKey)));
    const list = el(doc, 'div', 'kb-list');
    for (const act of KEYBIND_ACTIONS) {
      if (act.group !== grp.id) continue;
      const row = el(doc, 'div', 'kb-row');
      const actLabel = kt('act_' + act.id);
      const name = el(doc, 'span', 'kb-act', actLabel);
      name.title = actLabel;

      const btn = el(doc, 'button', 'kb-btn', '');
      btn.type = 'button';
      btn.dataset.act = act.id;
      btn.setAttribute('aria-label', actLabel);

      const rst = el(doc, 'button', 'kb-rst', '↺');
      rst.type = 'button';
      rst.dataset.resetAct = act.id;
      rst.title = kt('resetOne');
      rst.setAttribute('aria-label', kt('resetOneAria', { action: actLabel }));

      btnById.set(act.id, btn);
      rstById.set(act.id, rst);
      row.append(name, btn, rst);
      list.appendChild(row);
    }
    gEl.appendChild(list);
    groupsEl.appendChild(gEl);
  }

  panel.append(head, statusBar, groupsEl);
  host.appendChild(panel);

  let listeningId = null;
  let flashTimers = [];
  let absorbStop = null; // removes the listeners that hold back the release of a captured mouse press

  const currentBindings = () => (game && game.keybinds) || (game && game.input && game.input.bindings) || DEFAULT_BINDINGS;

  const setStatus = (text, tone = '', showCancel = false) => {
    statusText.textContent = text || '';
    statusBar.className = 'kb-status' + (tone ? ' ' + tone : '');
    statusBar.hidden = !text;
    cancelBtn.hidden = !showCancel;
  };

  const clearFlashes = () => {
    for (const id of flashTimers) clearTimeout(id);
    flashTimers.length = 0;
    for (const b of btnById.values()) b.classList.remove('flash-swap', 'flash-warn');
  };

  const flashButton = (id, cls) => {
    const b = btnById.get(id);
    if (!b) return;
    b.classList.add(cls);
    const tid = setTimeout(() => b.classList.remove(cls), KEYBIND_CONFIG.statusFlashMs);
    flashTimers.push(tid);
  };

  const sync = () => {
    const binds = currentBindings();
    for (const act of KEYBIND_ACTIONS) {
      const btn = btnById.get(act.id);
      const rst = rstById.get(act.id);
      const mod = isModified(binds, act.id);
      const isListen = listeningId === act.id;
      if (btn) {
        btn.textContent = isListen ? kt('pressKey') : formatKey(binds[act.id] || act.def);
        btn.classList.toggle('custom', mod && !isListen);
        btn.classList.toggle('listening', isListen);
        btn.setAttribute('aria-pressed', isListen ? 'true' : 'false');
      }
      if (rst) rst.disabled = !mod;
    }
    resetAllBtn.disabled = !isModified(binds);
  };


  const stopCaptureListeners = () => {
    if (!win) return;
    win.removeEventListener('keydown', onCaptureKey, true);
    win.removeEventListener('mousedown', onCaptureMouse, true);
    win.removeEventListener('contextmenu', onBlockEvent, true);
    win.removeEventListener('auxclick', onBlockEvent, true);
    win.removeEventListener('blur', onBlurCancel);
  };

  const cancel = (silent = false) => {
    if (!listeningId) return;
    const prevBtn = btnById.get(listeningId);
    listeningId = null;
    stopCaptureListeners();
    if (silent) setStatus('');
    else setStatus(kt('cancelled'));
    sync();
    prevBtn?.focus?.({ preventScroll: true });
  };

  const applyToken = (actionId, token) => {
    listeningId = null;
    stopCaptureListeners();
    clearFlashes();

    const res = rebindAction(currentBindings(), actionId, token);
    const actName = kt('act_' + actionId);
    if (!res.ok) {
      if (res.reason === 'reserved') {
        setStatus(kt('reservedRefused', { key: formatKey(token) }), 'warn');
      } else if (res.reason === 'invalid') {
        setStatus(kt('invalidRefused'), 'warn');
      } else {
        const others = res.conflicts.map((cid) => kt('act_' + cid)).join(', ');
        setStatus(kt('conflictRefused', { action: actName, key: formatKey(token), others }), 'warn');
      }
      flashButton(actionId, 'flash-warn');
      sync();
      return;
    }

    if (res.reason !== 'unchanged') {
      game?.setKeybinds?.(res.bindings);
      game?.audio?.ui?.();
    }
    if (res.swapped) {
      setStatus(kt('swappedOk', {
        action: actName,
        key: formatKey(token),
        other: kt('act_' + res.swapped.id),
        otherKey: formatKey(res.swapped.to),
      }), 'swap');
      flashButton(actionId, 'flash-swap');
      flashButton(res.swapped.id, 'flash-swap');
    } else {
      setStatus(kt('boundOk', { action: actName, key: formatKey(token) }));
    }
    sync();
    btnById.get(actionId)?.focus?.({ preventScroll: true });
  };

  function onBlockEvent(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation?.();
  }

  function onCaptureKey(e) {
    if (!listeningId) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation?.();
    if (e.repeat) return;
    if (e.code === 'Escape') { cancel(false); return; }
    applyToken(listeningId, e.code);
  }

  // The release of a captured mouse press must do nothing: the left button's click would press whatever it
  // lands on, the back / forward buttons navigate the page on release (Chrome), the right one opens a menu.
  const RELEASE_EVENTS = ['mouseup', 'click', 'auxclick', 'contextmenu'];
  const absorbRelease = (button) => {
    if (!win) return;
    absorbStop?.();
    const block = (e) => {
      if (e.type !== 'contextmenu' && e.button !== button) return;
      onBlockEvent(e);
      if (e.type === 'click' || e.type === 'auxclick') absorbStop?.();
    };
    for (const t of RELEASE_EVENTS) win.addEventListener(t, block, true);
    const timer = setTimeout(() => absorbStop?.(), KEYBIND_CONFIG.releaseHoldMs);
    absorbStop = () => {
      for (const t of RELEASE_EVENTS) win.removeEventListener(t, block, true);
      clearTimeout(timer);
      absorbStop = null;
    };
  };

  // any button binds, except that a left press away from the listening key cancels (a stray click elsewhere
  // must not move Fire off the left button)
  function onCaptureMouse(e) {
    if (!listeningId) return;
    const target = e.target;
    const onCancel = target && (target === cancelBtn || target.closest?.('.kb-cancel'));
    if (typeof e.button !== 'number' || e.button < 0 || e.button >= KEYBIND_CONFIG.mouseButtons) return;
    onBlockEvent(e);
    absorbRelease(e.button);
    const own = btnById.get(listeningId);
    if (onCancel || (e.button === 0 && target !== own && target?.closest?.('.kb-btn') !== own)) { cancel(false); return; }
    applyToken(listeningId, 'Mouse' + e.button);
  }

  function onBlurCancel() { cancel(true); }

  const startListening = (actionId) => {
    if (listeningId) cancel(true);
    listeningId = actionId;
    setStatus(kt('listeningHint', { action: kt('act_' + actionId) }), 'listening', true);
    sync();
    if (win) {
      win.addEventListener('keydown', onCaptureKey, true);
      win.addEventListener('mousedown', onCaptureMouse, true);
      win.addEventListener('contextmenu', onBlockEvent, true);
      win.addEventListener('auxclick', onBlockEvent, true);
      win.addEventListener('blur', onBlurCancel);
    }
  };

  groupsEl.addEventListener('click', (e) => {
    const target = e.target;
    const bindBtn = target?.closest?.('.kb-btn');
    if (bindBtn && bindBtn.dataset.act) {
      game?.audio?.ui?.();
      startListening(bindBtn.dataset.act);
      return;
    }
    const rstBtn = target?.closest?.('.kb-rst');
    if (rstBtn && rstBtn.dataset.resetAct && !rstBtn.disabled) {
      const actId = rstBtn.dataset.resetAct;
      const res = resetAction(currentBindings(), actId);
      if (res.ok) {
        game?.setKeybinds?.(res.bindings);
        game?.audio?.ui?.();
        setStatus(kt('resetOneOk', { action: kt('act_' + actId), key: formatKey(res.bindings[actId]) }));
        sync();
      }
    }
  });

  cancelBtn.addEventListener('click', () => cancel(false));

  resetAllBtn.addEventListener('click', () => {
    if (listeningId) cancel(true);
    clearFlashes();
    game?.setKeybinds?.(resetAllBindings());
    game?.audio?.ui?.();
    setStatus(kt('resetAllOk'));
    sync();
  });

  sync();
  return { panel, sync, cancel: () => cancel(true), isListening: () => !!listeningId };
}
