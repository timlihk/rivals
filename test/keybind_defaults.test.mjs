// Default equivalence of key rebinding: with the shipped bindings, the real src/input.js must react to every
// key and mouse button exactly as it did before rebinding existed, in every state (on foot, aiming, aim
// toggle, hands busy, drone piloting, charges out, dead or paused without pointer lock, menus, text fields,
// pointer lock lost and regained).
//
// The reference is a second real Input whose keyboard / mouse listeners are replaced by the pre-rebinding
// handlers (copied below from src/input.js at 609d7f85). Both instances see the same events; everything the
// game reads from the input layer is compared after every event.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input.js';
import { AIM_KEY } from '../src/aim_toggle.js';
import { DEFAULT_BINDINGS, KEYBIND_ACTIONS } from '../src/config_keybind.js';

function env() {
  const bag = { window: {}, document: {} };
  const target = (b) => ({ addEventListener: (t, f) => { (b[t] = b[t] || []).push(f); }, removeEventListener() {} });
  const win = target(bag.window), doc = target(bag.document);
  doc.pointerLockElement = null; doc.hidden = false; doc.exitPointerLock = () => {};
  globalThis.window = win; globalThis.document = doc;
  return { bag, doc };
}

function make(reference) {
  const e = env();
  const canvas = { tagName: 'CANVAS', requestPointerLock() {} };
  const input = new Input(canvas);
  input._now = () => 0; input._storage = null;
  let pauses = 0;
  input.onPause = () => { pauses++; };
  if (reference) installReference(e.bag, input, canvas);
  const fire = (where, type, ev) => (e.bag[where][type] || []).forEach((f) => f(ev));
  return { input, canvas, doc: e.doc, win: globalThis.window, fire, pauses: () => pauses };
}

// the keyboard and mouse handlers of src/input.js before rebinding (609d7f85), verbatim apart from `this`
function installReference(bag, self, canvas) {
  bag.window.keydown = [(e) => {
    const tag = e.target && e.target.tagName;
    if (e.code === AIM_KEY && (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')) return;
    if (e.repeat) { if (self.locked || (e.code === 'Tab' && self._inMatch())) e.preventDefault(); return; }
    self.keys.add(e.code);
    self.pressed.add(e.code);
    if (e.code === AIM_KEY) self._syncAim();
    if (e.code === 'Tab' && self._inMatch()) e.preventDefault();
    if (self.locked && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'KeyQ' || e.code === 'KeyE' || e.code === 'KeyX' || e.code === 'KeyG' || e.code === 'KeyR' || e.code === 'KeyC' || e.code === AIM_KEY)) e.preventDefault();
  }];
  bag.window.keyup = [(e) => {
    self.keys.delete(e.code);
    if (e.code === AIM_KEY) self._syncAim();
  }];
  bag.document.mousedown = [(e) => {
    if (e.button === 0 && (self.locked || e.target === canvas)) self.spectateNext = true;
    if (!self.locked) return;
    if (e.button === 0 || e.button === 2) self._noteMouseButton(e.button, true);
    if (e.button === 2) {
      if (self.aimToggle && !self.touch && !self._isMomentaryAds()) self._toggleAds();
      else { self._mouseBtn2 = true; self._syncAim(); self.btnPressed[2] = true; }
    } else if (e.button < 3) {
      self.btn[e.button] = true; self.btnPressed[e.button] = true;
    }
    e.preventDefault();
  }];
  bag.document.mouseup = [(e) => {
    if (e.button === 0 || e.button === 2) self._noteMouseButton(e.button, false);
    if (e.button === 2) { self._mouseBtn2 = false; self._syncAim(); }
    else if (e.button < 3) self.btn[e.button] = false;
    // the one intended difference: the back / forward buttons no longer navigate away while captured
    if (self.locked && e.button >= 3) e.preventDefault();
  }];
}

const ACTION_TOKENS = KEYBIND_ACTIONS.map((a) => a.def);
const EXTRA_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight', 'BracketLeft', 'BracketRight',
  'Escape', 'Digit4', 'Digit9', 'KeyZ', 'KeyP', 'KeyV', 'F5', 'ControlLeft', 'AltLeft', 'Numpad1', 'Backquote', 'Slash'];
const KEYS = [...new Set([...ACTION_TOKENS.filter((t) => !t.startsWith('Mouse')), ...EXTRA_KEYS])];
const TAGS = [undefined, 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'BODY'];
const READ_CODES = [...KEYS, 'swap', 'zoomIn', 'zoomOut'];

function ev(h, extra) {
  return { prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {}, target: h.canvas, ...extra };
}

function apply(h, op) {
  const { input, canvas, doc } = h;
  globalThis.window = h.win; globalThis.document = doc; // Input reads the globals (pointer lock owner)
  let e = null;
  switch (op.t) {
    case 'kd': e = ev(h, { code: op.code, repeat: !!op.repeat, target: op.tag ? { tagName: op.tag } : canvas }); h.fire('window', 'keydown', e); break;
    case 'ku': e = ev(h, { code: op.code }); h.fire('window', 'keyup', e); break;
    case 'md': e = ev(h, { button: op.b, target: op.off ? { tagName: 'DIV' } : canvas }); h.fire('document', 'mousedown', e); break;
    case 'mu': e = ev(h, { button: op.b }); h.fire('document', 'mouseup', e); break;
    case 'wheel': e = ev(h, { deltaY: op.d }); h.fire('document', 'wheel', e); break;
    case 'ctx': e = ev(h, {}); h.fire('document', 'contextmenu', e); break;
    case 'lock': doc.pointerLockElement = op.on ? canvas : null; h.fire('document', 'pointerlockchange', ev(h, {})); break;
    case 'blur': h.fire('window', 'blur', ev(h, {})); break;
    case 'fly': input.setFlyMode(op.on); break;
    case 'aimToggle': input.setAimToggle(op.on); break;
    case 'ads': input.setAdsMode(op.mode); break;
    case 'match': input.matchActive = op.on; break;
    case 'hands': input.setFireLock(op.on); break;
    case 'end': input.endFrame(); break;
    default: throw new Error('unknown op ' + op.t);
  }
  return e ? e.prevented : null;
}

// everything the game reads from the input layer (src/player.js, weapons.js, specials_play_drone.js,
// touch_look.js, aim_controls.js, mode_tdm_*.js, hud_practice.js ...)
function reading(h, prevented) {
  const i = h.input;
  const out = {
    prevented, pauses: h.pauses(),
    btn: [0, 1, 2].map((n) => !!i.btn[n]).join(), btnPressed: [0, 1, 2].map((n) => !!i.btnPressed[n]).join(),
    adsOn: !!i.adsOn, score: !!i.scoreHeld, spectateNext: !!i.spectateNext, wheel: i.wheel,
    flyUp: !!i.flyUp, flyDown: !!i.flyDown, locked: !!i.locked,
  };
  for (const c of READ_CODES) out[c] = [i.keys.has(c), i.down(c), i.hit(c)].map(Number).join('');
  return out;
}

function compare(ops, label) {
  const a = make(true), b = make(false);
  b.input.setBindings?.(DEFAULT_BINDINGS);
  ops.forEach((op, n) => {
    const ra = reading(a, apply(a, op)), rb = reading(b, apply(b, op));
    assert.deepEqual(rb, ra, `${label}: step ${n} ${JSON.stringify(op)} (history ${JSON.stringify(ops.slice(Math.max(0, n - 5), n))})`);
  });
}

const STATES = {
  'menu (no lock, no match)': [],
  'on foot': [{ t: 'lock', on: true }],
  'aiming, right button held': [{ t: 'lock', on: true }, { t: 'md', b: 2 }],
  'aim toggle on': [{ t: 'aimToggle', on: true }, { t: 'lock', on: true }, { t: 'md', b: 2 }, { t: 'mu', b: 2 }],
  'aiming with F held': [{ t: 'lock', on: true }, { t: 'kd', code: 'KeyF' }],
  'hands busy (vault)': [{ t: 'lock', on: true }, { t: 'hands', on: true }],
  'drone piloting': [{ t: 'lock', on: true }, { t: 'fly', on: true }, { t: 'ads', mode: 'recall' }],
  'drone piloting, toggle aim': [{ t: 'aimToggle', on: true }, { t: 'lock', on: true }, { t: 'fly', on: true }, { t: 'ads', mode: 'recall' }],
  'charges out': [{ t: 'lock', on: true }, { t: 'ads', mode: 'detonate' }],
  'no-ADS weapon': [{ t: 'lock', on: true }, { t: 'ads', mode: 'none' }],
  'dead or spectating, mouse free': [{ t: 'match', on: true }],
  'paused (lock lost in a match)': [{ t: 'match', on: true }, { t: 'lock', on: true }, { t: 'kd', code: 'KeyW' }, { t: 'lock', on: false }],
  'lock regained': [{ t: 'match', on: true }, { t: 'lock', on: true }, { t: 'kd', code: 'ShiftLeft' }, { t: 'lock', on: false }, { t: 'lock', on: true }],
  'window blurred': [{ t: 'lock', on: true }, { t: 'kd', code: 'KeyW' }, { t: 'md', b: 0 }, { t: 'blur' }],
};

for (const [name, setup] of Object.entries(STATES)) {
  test(`default bindings: every key behaves as before rebinding, ${name}`, () => {
    for (const code of KEYS) {
      for (const tag of TAGS) {
        compare([...setup, { t: 'kd', code, tag }, { t: 'kd', code, tag, repeat: true }, { t: 'end' }, { t: 'ku', code }], `${name} ${code} in ${tag || 'canvas'}`);
      }
    }
  });
  test(`default bindings: every mouse button and the wheel behave as before rebinding, ${name}`, () => {
    for (let b = 0; b < 5; b++) {
      for (const off of [false, true]) {
        compare([...setup, { t: 'md', b, off }, { t: 'ctx' }, { t: 'end' }, { t: 'mu', b }, { t: 'wheel', d: 3 }], `${name} button ${b}${off ? ' off canvas' : ''}`);
      }
    }
  });
}

test('default bindings: random event sequences match the pre-rebinding input layer', () => {
  let s = 7;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const op = () => {
    const r = rnd();
    if (r < 0.34) return { t: 'kd', code: pick(KEYS), repeat: rnd() < 0.08, tag: pick(TAGS) };
    if (r < 0.58) return { t: 'ku', code: pick(KEYS) };
    if (r < 0.68) return { t: 'md', b: Math.floor(rnd() * 5), off: rnd() < 0.3 };
    if (r < 0.77) return { t: 'mu', b: Math.floor(rnd() * 5) };
    if (r < 0.79) return { t: 'wheel', d: rnd() < 0.5 ? -3 : 3 };
    if (r < 0.85) return { t: 'lock', on: rnd() < 0.75 };
    if (r < 0.86) return { t: 'blur' };
    if (r < 0.90) return { t: 'fly', on: rnd() < 0.5 };
    if (r < 0.91) return { t: 'aimToggle', on: rnd() < 0.5 };
    if (r < 0.93) return { t: 'ads', mode: pick(['aim', 'detonate', 'recall', 'none']) };
    if (r < 0.94) return { t: 'match', on: rnd() < 0.5 };
    if (r < 0.95) return { t: 'hands', on: rnd() < 0.5 };
    return { t: 'end' };
  };
  for (let n = 0; n < 400; n++) compare(Array.from({ length: 50 }, op), `sequence ${n}`);
});

test('default bindings: the drone grenade drop key (G) behaves as before rebinding while piloting', () => {
  const drone = STATES['drone piloting'];
  for (const tag of TAGS) {
    compare([...drone, { t: 'kd', code: 'KeyG', tag }, { t: 'end' }, { t: 'kd', code: 'KeyG', tag, repeat: true }, { t: 'ku', code: 'KeyG' },
      { t: 'fly', on: false }, { t: 'kd', code: 'KeyG', tag }, { t: 'fly', on: true }, { t: 'ku', code: 'KeyG' }], `drone drop G in ${tag || 'canvas'}`);
  }
  const b = make(false);
  b.input.setBindings(DEFAULT_BINDINGS);
  for (const op of [...drone, { t: 'kd', code: 'KeyG' }]) apply(b, op);
  assert.equal(b.input.hit('KeyG'), true, 'the drone reads hit(KeyG) as the drop (src/specials_play_drone.js)');
  assert.ok(KEYBIND_ACTIONS.some((a) => a.id === 'droneBomb' && a.def === 'KeyG'), 'the drop is a rebindable action');
});
