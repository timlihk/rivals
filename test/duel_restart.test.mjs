// A guest's restart request in an online duel (src/duel_restart.js) and the pause card that opened because the
// player left the page (src/away_pause.js): the plain state behind both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASK, idleAsk, stepAsk, askNote, hostCanAnswer } from '../src/duel_restart.js';
import { AWAY, newAway, onPauseOpen, onLeave, closesOnReturn } from '../src/away_pause.js';
import { cleanMsg } from '../src/net_validate.js';

test('asking once opens the request; asking again while it is open sends nothing new', () => {
  const a = stepAsk(idleAsk(), 'ask', 1000);
  assert.deepEqual(a, { state: 'asked', at: 1000 });
  assert.equal(stepAsk(a, 'ask', 3000), a);
  assert.equal(askNote(a), 'lan.restartWaiting');
});

test('no answer in time closes the request with a note, and the note clears', () => {
  const a = stepAsk(idleAsk(), 'ask', 0);
  assert.equal(stepAsk(a, 'tick', ASK.wait * 1000 - 1), a);
  const b = stepAsk(a, 'tick', ASK.wait * 1000);
  assert.equal(b.state, 'noAnswer');
  assert.equal(askNote(b), 'lan.restartNoAnswer');
  assert.equal(stepAsk(b, 'tick', b.at + ASK.note * 1000).state, 'idle');
  assert.equal(stepAsk(b, 'ask', b.at + 10).state, 'asked', 'can ask again at once');
});

test('the host declining shows on the guest; a decline nobody asked for does nothing', () => {
  const a = stepAsk(idleAsk(), 'ask', 0), d = stepAsk(a, 'declined', 500);
  assert.equal(d.state, 'declined');
  assert.equal(askNote(d), 'lan.restartDeclined');
  const idle = idleAsk();
  assert.equal(stepAsk(idle, 'declined', 500), idle);
});

test('a new match clears whatever was pending', () => {
  assert.equal(stepAsk(stepAsk(idleAsk(), 'ask', 0), 'started', 10).state, 'idle');
  assert.equal(askNote(idleAsk()), '');
});

test('only a duel host in or just after a match is asked', () => {
  const g = (o) => ({ mp: { role: 'host' }, mode: 'duel', state: 'live', _inMatch() { return ['countdown', 'live', 'roundEnd'].includes(this.state); }, ...o });
  assert.equal(hostCanAnswer(g()), true);
  assert.equal(hostCanAnswer(g({ state: 'matchEnd' })), true);
  assert.equal(hostCanAnswer(g({ state: 'menu' })), false);
  assert.equal(hostCanAnswer(g({ mp: { role: 'guest' } })), false);
  assert.equal(hostCanAnswer(g({ mode: 'tdm' })), false);
  assert.equal(hostCanAnswer(g({ mp: null })), false);
});

test("the wire takes the request and the host's answer, and drops a bad answer field", () => {
  assert.ok(cleanMsg({ t: 'again', ts: 5 }));
  const no = cleanMsg({ t: 'again', a: 0, ts: 5 });
  assert.equal(no && no.a, 0);
  const bad = cleanMsg({ t: 'again', a: 'yes', ts: 5 });
  assert.ok(!bad || bad.a === undefined);
});

test('a card opened by leaving the page closes on return; one opened on purpose stays', () => {
  const on = { online: true, paused: true, inMatch: true };
  // the mouse capture went first, the window a moment later
  let a = onPauseOpen(newAway(), 1000, false);
  assert.equal(closesOnReturn(a, on), false, 'Esc: stays');
  a = onLeave(a, 1000 + AWAY.link, true);
  assert.equal(closesOnReturn(a, on), true);
  // opened while the page was already hidden
  assert.equal(closesOnReturn(onPauseOpen(newAway(), 0, true), on), true);
  // opened on purpose, the player left much later
  const late = onLeave(onPauseOpen(newAway(), 0, false), AWAY.link + 1, true);
  assert.equal(closesOnReturn(late, on), false);
});

test('never offline, never outside a match, never without a card', () => {
  const a = onPauseOpen(newAway(), 0, true);
  assert.equal(closesOnReturn(a, { online: false, paused: true, inMatch: true }), false);
  assert.equal(closesOnReturn(a, { online: true, paused: true, inMatch: false }), false);
  assert.equal(closesOnReturn(a, { online: true, paused: false, inMatch: true }), false);
  assert.equal(onLeave(newAway(), 5, false).byAway, false, 'leaving with no card marks nothing');
});
