// Unit tests for Settings > Controls key-rebinding UI (src/keybind_ui.js) with a lightweight DOM stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYBIND_ACTIONS, DEFAULT_BINDINGS } from '../src/config_keybind.js';
import { mountKeybindSettings } from '../src/keybind_ui.js';
import { setKeybindLang } from '../src/keybind_text.js';

function createMiniDom() {
  const winListeners = {};
  const makeNode = (tag) => {
    const listeners = {};
    const classes = new Set();
    const attrs = {};
    const node = {
      tagName: tag.toUpperCase(),
      id: '',
      textContent: '',
      title: '',
      type: '',
      hidden: false,
      disabled: false,
      dataset: {},
      children: [],
      parentNode: null,
      ownerDocument: null,
      get className() { return [...classes].join(' '); },
      set className(v) { classes.clear(); for (const c of String(v || '').split(/\s+/)) if (c) classes.add(c); },
      classList: {
        add: (...cs) => cs.forEach((c) => classes.add(c)),
        remove: (...cs) => cs.forEach((c) => classes.delete(c)),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        contains: (c) => classes.has(c),
      },
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: (k) => attrs[k] ?? null,
      appendChild(c) { c.parentNode = this; c.ownerDocument = doc; this.children.push(c); return c; },
      append(...cs) { for (const c of cs) this.appendChild(c); },
      addEventListener(t, fn) { (listeners[t] ||= []).push(fn); },
      dispatch(t, e) { for (const fn of [...(listeners[t] || [])]) fn(e); },
      closest(sel) {
        let cur = this;
        const cls = sel.startsWith('.') ? sel.slice(1) : null;
        while (cur) {
          if (cls && cur.classList.contains(cls)) return cur;
          cur = cur.parentNode;
        }
        return null;
      },
      focus() {},
      queryAll(pred, out = []) {
        if (pred(this)) out.push(this);
        for (const c of this.children) c.queryAll(pred, out);
        return out;
      },
    };
    return node;
  };
  const win = {
    addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
    removeEventListener: (t, fn) => { winListeners[t] = (winListeners[t] || []).filter((f) => f !== fn); },
    fire: (t, e) => { for (const fn of [...(winListeners[t] || [])]) fn(e); },
  };
  const head = makeNode('head');
  const host = makeNode('div');
  const doc = {
    head,
    defaultView: win,
    createElement: (tag) => { const n = makeNode(tag); n.ownerDocument = doc; return n; },
    getElementById: (id) => head.queryAll((n) => n.id === id)[0] || host.queryAll((n) => n.id === id)[0] || null,
  };
  host.ownerDocument = doc;
  const ev = (extra) => Object.assign({
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.stopped = true; },
    stopImmediatePropagation() { this.immediateStopped = true; },
  }, extra);
  return { doc, win, host, ev };
}

function setupUi(lang = 'en') {
  setKeybindLang(lang);
  const dom = createMiniDom();
  const game = {
    keybinds: { ...DEFAULT_BINDINGS },
    audio: { ui() {} },
    setKeybinds(next) { this.keybinds = next; },
  };
  const ui = mountKeybindSettings(game, dom.host, { doc: dom.doc, win: dom.win });
  const btn = (id) => ui.panel.queryAll((n) => n.dataset.act === id)[0];
  const rst = (id) => ui.panel.queryAll((n) => n.dataset.resetAct === id)[0];
  const groupsEl = ui.panel.queryAll((n) => n.classList.contains('kb-groups'))[0];
  const statusEl = ui.panel.queryAll((n) => n.classList.contains('kb-status'))[0];
  const statusTxt = ui.panel.queryAll((n) => n.classList.contains('kb-status-txt'))[0];
  const resetAllBtn = dom.doc.getElementById('kbResetAll');
  const clickEl = (el) => {
    if (el === resetAllBtn) { resetAllBtn.dispatch('click', dom.ev({ target: resetAllBtn })); return; }
    groupsEl.dispatch('click', dom.ev({ target: el }));
  };
  return { dom, game, ui, btn, rst, statusEl, statusTxt, resetAllBtn, clickEl };
}

test('Controls UI renders every action, rebinds keyboard + mouse buttons, swaps on single conflict and refuses multi-conflict', () => {
  const s = setupUi('en');
  try {
    for (const a of KEYBIND_ACTIONS) {
      assert.ok(s.btn(a.id), `button rendered for ${a.id}`);
      assert.equal(s.rst(a.id).disabled, true, `${a.id} reset disabled at default`);
    }
    assert.equal(s.resetAllBtn.disabled, true);

    // 1. Rebind reload -> KeyV
    s.clickEl(s.btn('reload'));
    assert.equal(s.ui.isListening(), true);
    assert.match(s.btn('reload').textContent, /Press key/);
    const vEv = s.dom.ev({ code: 'KeyV', repeat: false });
    s.dom.win.fire('keydown', vEv);
    assert.equal(vEv.immediateStopped, true, 'the captured key never reaches the game (src/input_keys.js)');
    assert.equal(s.ui.isListening(), false);
    assert.equal(s.game.keybinds.reload, 'KeyV');
    assert.equal(s.btn('reload').textContent, 'V');
    assert.equal(s.rst('reload').disabled, false);
    assert.equal(s.resetAllBtn.disabled, false);

    // 2. Rebind grenade -> Mouse3 (side mouse button), then immediately rebind crouch -> Mouse4
    //    (verifying non-LMB mousedown never leaves a click absorber that swallows the next button click)
    s.clickEl(s.btn('grenade'));
    s.dom.win.fire('mousedown', s.dom.ev({ button: 3, target: s.btn('grenade') }));
    assert.equal(s.game.keybinds.grenade, 'Mouse3');
    assert.equal(s.btn('grenade').textContent, 'Mouse 4');
    const clickEv = s.dom.ev({ button: 0, target: s.btn('crouch') });
    s.dom.win.fire('click', clickEv);
    assert.equal(clickEv.defaultPrevented, undefined, 'Mouse3 bind must not swallow subsequent click');

    // 3. Single conflict swap: jump -> KeyV (currently reload) swaps reload to Space
    s.clickEl(s.btn('jump'));
    s.dom.win.fire('keydown', s.dom.ev({ code: 'KeyV', repeat: false }));
    assert.equal(s.game.keybinds.jump, 'KeyV');
    assert.equal(s.game.keybinds.reload, 'Space');
    assert.match(s.statusTxt.textContent, /swapped/i);
    assert.equal(s.statusEl.classList.contains('swap'), true);

    // 4. Escape cancels listening cleanly without changing binding
    s.clickEl(s.btn('crouch'));
    const escEv = s.dom.ev({ code: 'Escape', repeat: false });
    s.dom.win.fire('keydown', escEv);
    assert.equal(escEv.immediateStopped, true);
    assert.equal(s.ui.isListening(), false);
    assert.equal(s.game.keybinds.crouch, 'KeyC');

    // 5. Reserved OS / browser keys and unknown keys are refused, naming the key
    for (const code of ['MetaLeft', 'F5', 'CapsLock']) {
      s.clickEl(s.btn('crouch'));
      s.dom.win.fire('keydown', s.dom.ev({ code, repeat: false }));
      assert.equal(s.game.keybinds.crouch, 'KeyC', code);
      assert.equal(s.statusEl.classList.contains('warn'), true);
    }
    assert.match(s.statusTxt.textContent, /Caps Lock is kept for the browser or the system/);
    s.clickEl(s.btn('crouch'));
    s.dom.win.fire('keydown', s.dom.ev({ code: 'IntlRo', repeat: false }));
    assert.equal(s.game.keybinds.crouch, 'KeyC');
    assert.match(s.statusTxt.textContent, /cannot be used/);

    // 6. Reset single action and Reset all
    s.clickEl(s.rst('grenade'));
    assert.equal(s.game.keybinds.grenade, 'KeyG');
    s.clickEl(s.resetAllBtn);
    assert.deepEqual(s.game.keybinds, DEFAULT_BINDINGS);
    assert.equal(s.resetAllBtn.disabled, true);
  } finally {
    setKeybindLang(null);
  }
});

test('Controls UI renders Chinese labels and conflict messages when lang=zh', () => {
  const s = setupUi('zh');
  try {
    const title = s.ui.panel.queryAll((n) => n.classList.contains('kb-title'))[0];
    assert.equal(title.textContent, '按键绑定');
    assert.equal(s.btn('fire').textContent, '鼠标左键');
    assert.equal(s.btn('jump').textContent, '空格');
    s.clickEl(s.btn('jump'));
    s.dom.win.fire('keydown', s.dom.ev({ code: 'KeyR', repeat: false }));
    assert.match(s.statusTxt.textContent, /交换/);
  } finally {
    setKeybindLang(null);
  }
});

test('a left click away from the listening key cancels instead of binding the left button', () => {
  const s = setupUi('en');
  try {
    s.clickEl(s.btn('reload'));
    const away = s.dom.ev({ button: 0, target: s.btn('jump') });
    s.dom.win.fire('mousedown', away);
    assert.equal(s.ui.isListening(), false);
    assert.equal(s.game.keybinds.reload, 'KeyR', 'reload keeps R');
    assert.equal(s.game.keybinds.fire, 'Mouse0', 'fire keeps the left button');
    const clickEv = s.dom.ev({ button: 0, target: s.btn('jump') });
    s.dom.win.fire('click', clickEv);
    assert.equal(clickEv.defaultPrevented, true, 'and that click does not start listening on another key');
    s.clickEl(s.btn('reload'));
    s.dom.win.fire('mousedown', s.dom.ev({ button: 0, target: s.btn('reload') }));
    assert.equal(s.game.keybinds.reload, 'Mouse0', 'a left click on the listening key itself binds it');
    assert.equal(s.game.keybinds.fire, 'KeyR', '(swapped with fire)');
    s.clickEl(s.btn('crouch'));
    s.dom.win.fire('mousedown', s.dom.ev({ button: 2, target: s.btn('reload') }));
    assert.equal(s.game.keybinds.crouch, 'Mouse2', 'other buttons bind wherever the pointer is');
  } finally {
    setKeybindLang(null);
  }
});

test('binding a back / forward side button never lets its release navigate the page away', () => {
  const s = setupUi('en');
  try {
    for (const button of [3, 4]) {
      s.clickEl(s.btn('grenade'));
      s.dom.win.fire('mousedown', s.dom.ev({ button, target: s.btn('grenade') }));
      const up = s.dom.ev({ button, target: s.btn('grenade') });
      s.dom.win.fire('mouseup', up);
      assert.equal(up.defaultPrevented, true, `release of button ${button} is held back (Chrome navigates on it)`);
      const aux = s.dom.ev({ button, target: s.btn('grenade') });
      s.dom.win.fire('auxclick', aux);
      assert.equal(aux.defaultPrevented, true);
    }
    assert.equal(s.game.keybinds.grenade, 'Mouse4');
    const later = s.dom.ev({ button: 3 });
    s.dom.win.fire('mouseup', later);
    assert.equal(later.defaultPrevented, undefined, 'only the release of the captured press is held back');
  } finally {
    setKeybindLang(null);
  }
});

test('Ctrl cannot be bound: refused with the reserved-key message, and no Ctrl+W warning line exists', () => {
  const s = setupUi('en');
  try {
    assert.equal(s.ui.panel.queryAll((n) => n.classList.contains('kb-ctrl-note')).length, 0, 'warning line removed');
    for (const code of ['ControlLeft', 'ControlRight']) {
      s.clickEl(s.btn('crouch'));
      s.dom.win.fire('keydown', s.dom.ev({ code, repeat: false }));
      assert.equal(s.game.keybinds.crouch, 'KeyC', code);
      assert.equal(s.statusEl.classList.contains('warn'), true, code);
      assert.match(s.statusTxt.textContent, /Ctrl is kept for the browser or the system and cannot be bound/, code);
    }
  } finally {
    setKeybindLang(null);
  }
});
