// The context action slot (pure logic, no DOM): features claim it, the highest priority claim is shown, a press
// fires its callback once. One slot for touch (a button above JUMP) and keyboard (CONTEXT.key, or the claim's
// own key, shown in a HUD hint). src/context_slot_ui.js draws it; the design notes explains the use.
//
//   const h = slot.claim({ id: 'vehicle', label: 'ctxEnter', icon: 'car', priority: CONTEXT.priority.vehicle,
//                          onFire: () => enter(), hold: false });
//   h.update({ label: 'ctxExit' });  h.release();
import { CONTEXT } from './config_context.js';

export const CONTEXT_ICONS = Object.freeze(['skip', 'star', 'car', 'grenade', 'flag']);
const KEY_RE = /^(Key[A-Z]|Digit[0-9])$/;

const fail = (msg) => { throw new TypeError('context slot: ' + msg); };

/** The display key of a KeyboardEvent.code ('KeyV' -> 'V', 'Digit4' -> '4'). */
export function keyLabel(code) {
  const s = String(code || '');
  return s.startsWith('Key') ? s.slice(3) : s.startsWith('Digit') ? s.slice(5) : s;
}

/** Hold time (ms) of a claim's hold field: 0 = a tap fires, true = CONTEXT.holdMs, a number is clamped. */
export function holdMsOf(hold) {
  if (hold === true) return CONTEXT.holdMs;
  if (!hold) return 0;
  if (!Number.isFinite(hold)) fail('hold must be a boolean or ms');
  return Math.min(CONTEXT.holdMax, Math.max(CONTEXT.holdMin, hold));
}

/** Check and normalise a claim; throws TypeError on a bad one (a feature bug, never player input). */
export function normaliseClaim(spec) {
  if (!spec || typeof spec !== 'object') fail('claim must be an object');
  const { id, label, icon, priority = 0, onFire, hold = false, key } = spec;
  if (typeof id !== 'string' || !id || id.length > 32) fail('id must be a short string');
  if (typeof label !== 'string' || !label || label.length > CONTEXT.maxLabel) fail('label must be a text key');
  if (icon != null && !CONTEXT_ICONS.includes(icon)) fail('unknown icon ' + icon);
  if (!Number.isFinite(priority)) fail('priority must be a number');
  if (typeof onFire !== 'function') fail('onFire must be a function');
  if (key != null && !KEY_RE.test(key)) fail('key must be a KeyX or DigitN code');
  return {
    id, label, icon: icon || null, onFire, key: key || CONTEXT.key, holdMs: holdMsOf(hold),
    priority: Math.min(CONTEXT.priorityMax, Math.max(CONTEXT.priorityMin, priority)),
  };
}

/** The claim that is shown: the highest priority, the newest on a tie. */
export function pickActive(claims) {
  let best = null;
  for (const c of claims) if (!best || c.priority > best.priority || (c.priority === best.priority && c.seq > best.seq)) best = c;
  return best;
}

/**
 * @param {{ now?: () => number }} [opts]
 */
export function createContextSlot(opts = {}) {
  const now = opts.now || (() => performance.now());
  const claims = new Map();
  const subs = new Set();
  let seq = 0, shown = null, shownSince = -Infinity, press = null, firedAt = -Infinity;
  let lastError = null;

  const view = (c) => (c ? { id: c.id, label: c.label, icon: c.icon, priority: c.priority, holdMs: c.holdMs, key: c.key } : null);
  const sig = (c) => (c ? [c.id, c.label, c.icon, c.holdMs, c.key].join('|') : '');
  const emit = (reason) => { for (const f of subs) f(reason); };

  function refresh() {
    const next = pickActive(claims.values()) || null;
    if (sig(next) !== sig(shown)) {
      shown = next; shownSince = now();
      if (press) press = null; // the action under the finger changed: never fire the new one from the old press
      emit('change');
    } else shown = next;
  }

  function fire(via) {
    const c = shown;
    if (!c || !press || press.fired) return false;
    press.fired = true;
    firedAt = now();
    try { c.onFire({ via, id: c.id }); } catch (e) { lastError = e; }
    emit('fired');
    return true;
  }

  const api = {
    claim(spec) {
      const c = { ...normaliseClaim(spec), seq: ++seq };
      claims.set(c.id, c);
      refresh();
      const id = c.id;
      return {
        id,
        update(patch) {
          const cur = claims.get(id);
          if (!cur) return false;
          claims.set(id, { ...normaliseClaim({ ...cur, hold: cur.holdMs, ...patch, id }), seq: cur.seq });
          refresh();
          return true;
        },
        release() { return api.release(id); },
        get active() { return !!shown && shown.id === id; },
      };
    },
    release(id) {
      if (!claims.delete(id)) return false;
      refresh();
      return true;
    },
    /** The shown claim ({ id, label, icon, priority, holdMs, key }) or null. */
    active() { return view(shown); },
    /** Finger down on the button / key went down. Returns 'fired', 'holding' or 'ignored'. */
    press(via = 'touch') {
      if (!shown || press) return 'ignored';
      if (now() - shownSince < CONTEXT.armMs) return 'ignored';
      press = { via, t0: now(), id: shown.id, fired: false };
      emit('press');
      if (!shown.holdMs) return fire(via) ? 'fired' : 'ignored';
      return 'holding';
    },
    /** Finger up / key released: a hold that has run its time fires here if tick did not see it. */
    lift(via = 'touch') {
      if (!press || press.via !== via) return false;
      const done = !!shown && shown.holdMs > 0 && now() - press.t0 >= shown.holdMs;
      if (done) fire(via);
      press = null;
      emit('lift');
      return done;
    },
    /** Let go without firing (page hidden, controls hidden, round reset). */
    cancel() { if (press) { press = null; emit('lift'); } },
    /** Redraw the shown claim (the key bindings changed). */
    refresh() { emit('change'); },
    /** Per frame: completes a hold that has run its time. */
    tick() {
      if (press && !press.fired && shown && shown.holdMs > 0 && now() - press.t0 >= shown.holdMs) fire(press.via);
    },
    /** Per frame on a keyboard: hit / held sets of KeyboardEvent.code (src/input.js pressed and keys). */
    keyFrame(hit, held) {
      const k = shown && shown.key;
      if (press && press.via === 'key' && !(k && held.has(k))) api.lift('key');
      else if (k && hit.has(k)) api.press('key');
      api.tick();
    },
    /** 0..1 of the running hold, 0 when nothing is held. */
    progress() {
      if (!press || !shown || !shown.holdMs) return 0;
      return Math.min(1, (now() - press.t0) / shown.holdMs);
    },
    get pressing() { return !!press; },
    get firedRecently() { return now() - firedAt < CONTEXT.firedMs; },
    get lastError() { return lastError; },
    /** fn(reason): 'change' | 'press' | 'lift' | 'fired'. Returns the unsubscribe function. */
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
  return api;
}
