// The context action slot (src/context_slot.js): claims, priorities, the arm delay, tap and hold-to-confirm,
// the keyboard path and validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createContextSlot, normaliseClaim, pickActive, keyLabel, holdMsOf } from '../src/context_slot.js';
import { CONTEXT } from '../src/config_context.js';

function clock() { const c = { t: 1000, now: () => c.t, go: (ms) => { c.t += ms; } }; return c; }
const armed = (c) => c.go(CONTEXT.armMs + 1);

test('a claim appears, a tap fires it once, release clears the slot', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  let n = 0;
  assert.equal(slot.active(), null);
  const h = slot.claim({ id: 'test', label: 'ctxTest', onFire: () => n++ });
  assert.equal(slot.active().id, 'test');
  assert.equal(slot.active().key, CONTEXT.key);
  armed(c);
  assert.equal(slot.press(), 'fired');
  assert.equal(slot.press(), 'ignored', 'a second finger on the held button does nothing');
  slot.lift();
  assert.equal(n, 1);
  assert.equal(h.release(), true);
  assert.equal(slot.active(), null);
  assert.equal(slot.press(), 'ignored');
  assert.equal(h.release(), false);
});

test('a press right after the action appears is ignored (arm delay)', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  let n = 0;
  slot.claim({ id: 'a', label: 'ctxSkip', onFire: () => n++ });
  c.go(CONTEXT.armMs - 10);
  assert.equal(slot.press(), 'ignored');
  slot.lift();
  c.go(20);
  assert.equal(slot.press(), 'fired');
  assert.equal(n, 1);
});

test('priorities: the higher wins, equal priority the newest, release reveals the next', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  const fired = [];
  const low = slot.claim({ id: 'reward', label: 'ctxReward', priority: 40, onFire: () => fired.push('reward') });
  const high = slot.claim({ id: 'vehicle', label: 'ctxEnter', priority: 70, onFire: () => fired.push('vehicle') });
  slot.claim({ id: 'low2', label: 'ctxTest', priority: 40, onFire: () => fired.push('low2') });
  assert.equal(slot.active().id, 'vehicle');
  assert.equal(high.active, true);
  assert.equal(low.active, false);
  high.release();
  assert.equal(slot.active().id, 'low2', 'equal priority: the newest claim');
  armed(c); slot.press(); slot.lift();
  assert.deepEqual(fired, ['low2']);
  // re-claiming the same id replaces it and counts as the newest
  slot.claim({ id: 'reward', label: 'ctxReward', priority: 40, onFire: () => fired.push('reward2') });
  assert.equal(slot.active().id, 'reward');
  assert.equal(pickActive([]), null);
});

test('update keeps the order on a tie and re-arms when the label changes', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  const a = slot.claim({ id: 'a', label: 'ctxEnter', priority: 50, onFire() {} });
  slot.claim({ id: 'b', label: 'ctxTest', priority: 50, onFire() {} });
  assert.equal(slot.active().id, 'b');
  a.update({ label: 'ctxExit' });
  assert.equal(slot.active().id, 'b', 'an update does not make a claim newer');
  const b2 = slot.claim({ id: 'b', label: 'ctxTest', priority: 10, onFire() {} });
  assert.equal(slot.active().label, 'ctxExit');
  armed(c);
  a.update({ label: 'ctxEnter' });
  assert.equal(slot.press(), 'ignored', 'the label just changed');
  assert.throws(() => b2.update({ priority: 'x' }), TypeError);
});

test('the action changing under a held finger never fires the new one', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  let n = 0, m = 0;
  slot.claim({ id: 'flag', label: 'ctxDropFlag', hold: true, priority: 60, onFire: () => n++ });
  armed(c);
  assert.equal(slot.press(), 'holding');
  c.go(100);
  slot.claim({ id: 'skip', label: 'ctxSkip', priority: 90, onFire: () => m++ });
  c.go(CONTEXT.holdMs);
  slot.tick();
  assert.equal(slot.lift(), false);
  assert.equal(n + m, 0);
});

test('hold-to-confirm: fires after the hold time, an early release cancels, cancel never fires', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  let n = 0;
  slot.claim({ id: 'flag', label: 'ctxDropFlag', hold: 500, onFire: () => n++ });
  armed(c);
  assert.equal(slot.press(), 'holding');
  c.go(250);
  assert.ok(Math.abs(slot.progress() - 0.5) < 1e-9);
  assert.equal(slot.lift(), false, 'released early');
  assert.equal(n, 0);
  slot.press(); c.go(499); slot.tick(); assert.equal(n, 0);
  c.go(2); slot.tick(); assert.equal(n, 1, 'fires at the hold time while still held');
  c.go(1000); slot.tick(); slot.lift(); assert.equal(n, 1, 'and only once');
  slot.press(); c.go(600); slot.cancel(); slot.tick(); assert.equal(n, 1);
  // a hold completed between frames fires on the lift
  slot.press(); c.go(600); assert.equal(slot.lift(), true); assert.equal(n, 2);
});

test('keyboard: the shown key presses, holds and releases the same way', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  let n = 0;
  slot.claim({ id: 'g', label: 'ctxDropGrenade', key: 'KeyG', hold: 300, onFire: () => n++ });
  armed(c);
  const none = new Set(), g = new Set(['KeyG']), v = new Set([CONTEXT.key]);
  slot.keyFrame(v, v); assert.equal(slot.pressing, false, 'the default key is not this claim\'s key');
  slot.keyFrame(g, g); assert.equal(slot.pressing, true);
  c.go(150); slot.keyFrame(none, g); assert.equal(n, 0);
  slot.press('touch'); slot.lift('touch'); assert.equal(slot.pressing, true, 'a touch lift does not end a key hold');
  c.go(200); slot.keyFrame(none, g); assert.equal(n, 1);
  slot.keyFrame(none, none); assert.equal(slot.pressing, false);
});

test('a throwing callback is caught and recorded, the slot keeps working', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  slot.claim({ id: 'bad', label: 'ctxTest', onFire: () => { throw new Error('boom'); } });
  armed(c);
  assert.equal(slot.press(), 'fired');
  assert.equal(slot.lastError.message, 'boom');
  assert.equal(slot.firedRecently, true);
});

test('subscribers hear change, press, fired and lift', () => {
  const c = clock(), slot = createContextSlot({ now: c.now });
  const heard = [];
  const off = slot.subscribe((r) => heard.push(r));
  const h = slot.claim({ id: 'x', label: 'ctxTest', onFire() {} });
  armed(c); slot.press(); slot.lift(); h.release();
  off();
  slot.claim({ id: 'y', label: 'ctxTest', onFire() {} });
  assert.deepEqual(heard, ['change', 'press', 'fired', 'lift', 'change']);
});

test('validation rejects bad claims', () => {
  const ok = { id: 'x', label: 'ctxTest', onFire() {} };
  assert.throws(() => normaliseClaim(null), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, id: '' }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, id: 'x'.repeat(33) }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, label: 5 }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, label: 'x'.repeat(CONTEXT.maxLabel + 1) }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, icon: 'rocket' }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, priority: NaN }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, onFire: 'x' }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, key: 'Space' }), TypeError);
  assert.throws(() => normaliseClaim({ ...ok, hold: 'long' }), TypeError);
  assert.equal(normaliseClaim({ ...ok, priority: 500 }).priority, CONTEXT.priorityMax);
  assert.equal(normaliseClaim({ ...ok, icon: 'car' }).icon, 'car');
  assert.equal(normaliseClaim(ok).holdMs, 0);
});

test('helpers: key labels and hold times', () => {
  assert.equal(keyLabel('KeyV'), 'V');
  assert.equal(keyLabel('Digit4'), '4');
  assert.equal(holdMsOf(true), CONTEXT.holdMs);
  assert.equal(holdMsOf(false), 0);
  assert.equal(holdMsOf(10), CONTEXT.holdMin);
  assert.equal(holdMsOf(1e6), CONTEXT.holdMax);
});
