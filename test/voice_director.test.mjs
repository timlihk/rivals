// The callout director (src/voice_director.js): priorities, cooldowns, gap, budget, staleness, urgent cut-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceDirector, speechSecs } from '../src/voice_director.js';
import { VOICE, VOICE_LINES } from '../src/config_voice.js';

const ev = (kind, speaker = 101, extra = {}) => ({ kind, speaker, ...extra });

test('the most important waiting line goes first', () => {
  const d = new VoiceDirector();
  d.raise(ev('reload', 101), 0); // needs contact: refused (no contact yet)
  d.raise(ev('hurt', 102), 0);
  d.raise(ev('spot', 103), 0);
  assert.equal(d.next(0).kind, 'spot');
});

test('a reload is only said while the team is in contact', () => {
  const d = new VoiceDirector();
  assert.equal(d.raise(ev('reload'), 0), false);
  d.raise(ev('spot', 102), 1);
  assert.equal(d.raise(ev('reload'), 2), true);
  assert.equal(d.raise(ev('reload'), 2 + VOICE.contactWindow + 1), false);
});

test('one line at a time: nothing else while one is held, and a gap after it', () => {
  const d = new VoiceDirector();
  d.raise(ev('spot', 101), 0);
  const a = d.next(0); d.hold(0, 1.5, a.prio);
  d.raise(ev('hurt', 102), 0.2);
  assert.equal(d.next(0.5), null, 'held');
  d.release(1);
  assert.equal(d.next(1.2), null, 'the gap');
  assert.equal(d.next(VOICE.gap + 0.01), null, 'stale by now (hurt waits 1 s)');
  d.raise(ev('hurt', 102), VOICE.gap + 0.1);
  assert.equal(d.next(VOICE.gap + 0.1).kind, 'hurt');
});

test('a line waiting past its age is dropped, not said late', () => {
  const d = new VoiceDirector();
  d.raise(ev('spot'), 0);
  assert.equal(d.next(VOICE_LINES.spot.maxAge + 0.01), null);
  assert.equal(d.pending.length, 0);
});

test('per-kind cooldown, per-speaker cooldown', () => {
  const d = new VoiceDirector();
  d.raise(ev('spot', 101), 0); d.next(0);
  const t = VOICE.gap + 0.1;
  d.raise(ev('spot', 102), t);
  assert.equal(d.next(t), null, 'spot cooldown is ' + VOICE_LINES.spot.cd + ' s');
  d.raise(ev('hurt', 101), t);
  assert.equal(d.next(t), null, 'speaker 101 spoke ' + t + ' s ago');
  d.raise(ev('hurt', 103), t);
  assert.equal(d.next(t).speaker, 103);
});

test('the budget caps the lines in a window: silence most of the time', () => {
  const d = new VoiceDirector();
  const kinds = ['spot', 'hurt', 'lowHp', 'manDown', 'air', 'droneUp', 'nadeOut', 'enemyDown', 'clear'];
  let said = 0;
  for (let i = 0; i < kinds.length; i++) {
    const t = i * (VOICE.gap + 0.01);
    d.raise(ev(kinds[i], 200 + i), t);
    if (d.next(t)) said++;
  }
  assert.equal(said, VOICE.budget);
});

test('an urgent line skips the gap and cuts in on a lesser line, but not on another urgent one', () => {
  const d = new VoiceDirector();
  d.raise(ev('spot', 101), 0); const a = d.next(0); d.hold(0, 2, a.prio);
  d.raise(ev('nadeWarn', 102), 0.3);
  const b = d.next(0.3);
  assert.equal(b.kind, 'nadeWarn'); assert.equal(b.cut, true);
  d.hold(0.3, 1, b.prio);
  d.raise(ev('won', 103), 0.4);
  assert.equal(d.next(0.4), null, 'won (90) does not cut in on a grenade warning (95)');
  d.release(1.2);
  assert.equal(d.next(1.2).kind, 'won', 'urgent: no gap after the warning');
});

test('lines about far things are refused; the same speaker and kind keep one entry', () => {
  const d = new VoiceDirector();
  assert.equal(d.raise(ev('spot', 101, { distM: VOICE_LINES.spot.relM + 1 }), 0), false);
  assert.equal(d.raise(ev('spot', 101, { distM: 10 }), 0), true);
  assert.equal(d.raise(ev('spot', 101, { distM: 12 }), 0.1), true);
  assert.equal(d.pending.length, 1);
  assert.equal(d.pending[0].distM, 12);
});

test('the queue is capped: the least important oldest line goes', () => {
  const d = new VoiceDirector();
  d.raise(ev('spot', 1), 0);
  for (let i = 0; i < VOICE.pending; i++) d.raise(ev('droneUp', 10 + i), 0.1);
  assert.equal(d.pending.length, VOICE.pending);
  assert.ok(d.pending.some((p) => p.kind === 'spot'));
});

test('speech length estimate is clamped', () => {
  assert.equal(speechSecs(''), VOICE.minHold);
  assert.equal(speechSecs('x'.repeat(500)), VOICE.maxHold);
  const d = new VoiceDirector(); d.hold(0, 99); assert.equal(d.holdUntil, VOICE.maxHold);
});
