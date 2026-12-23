// Seat recovery after a page freeze.
// A page frozen by Chrome (Page.setWebLifecycleState 'frozen') and then thawed ('active') fires `resume`
// while document.hidden is still true. `SeatRecovery.sleeping` must clear on that resume, or the page stays
// "away" and never recovers its seat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Net } from '../src/net.js';
import { lifecycle } from '../src/net_reconnect.js';

const TOKEN = 'a'.repeat(48);

test('resume and pageshow wake even while the page is still hidden', () => {
  // resume fires before the visibilitychange that makes the page visible, so hidden is still true.
  assert.equal(lifecycle('resume', true, undefined), 'wake');
  assert.equal(lifecycle('pageshow', true, undefined), 'wake');
  // freeze / pagehide / visibilitychange(hidden) still sleep; visibilitychange(visible) still wakes.
  assert.equal(lifecycle('freeze', true, undefined), 'sleep');
  assert.equal(lifecycle('freeze', false, undefined), 'sleep');
  assert.equal(lifecycle('pagehide', false, true), 'sleep');
  assert.equal(lifecycle('visibilitychange', true, undefined), 'sleep');
  assert.equal(lifecycle('visibilitychange', false, undefined), 'wake');
});

test('a freeze then resume clears SeatRecovery.sleeping even while document.hidden is still true', () => {
  const n = new Net();
  n.room = 'ABCD'; n.me = 2; n.hostId = 1; n.roster = [{ id: 1, n: 'Ada' }, { id: 2, n: 'Ben' }];
  n.ws = { readyState: 1, close() { this.readyState = 3; } };

  const doc = { hidden: false, listeners: {}, addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); } };
  const win = { listeners: {}, addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); } };
  const prevDoc = globalThis.document, prevWin = globalThis.window;
  globalThis.document = doc; globalThis.window = win;
  try {
    n.recovery.accept({ token: TOKEN, grace: 45000, away: [], boot: 'boot-1' });
    assert.ok(!n.recovery.sleeping, 'a seated page is awake');

    // DevTools Page.setWebLifecycleState 'frozen': visibilitychange(hidden) then freeze, both while hidden.
    doc.hidden = true;
    for (const fn of doc.listeners.visibilitychange || []) fn({ type: 'visibilitychange', persisted: undefined });
    for (const fn of doc.listeners.freeze || []) fn({ type: 'freeze', persisted: undefined });
    assert.equal(n.recovery.sleeping, true, 'freeze puts the page to sleep');
    assert.equal(n.ws, null, 'the socket is dropped on freeze');

    // DevTools Page.setWebLifecycleState 'active': resume fires, but hidden is still true.
    for (const fn of doc.listeners.resume || []) fn({ type: 'resume', persisted: undefined });
    assert.equal(n.recovery.sleeping, false, 'resume clears sleeping even though hidden is still true');
  } finally {
    n.recovery.clear();
    globalThis.document = prevDoc; globalThis.window = prevWin;
  }
});
