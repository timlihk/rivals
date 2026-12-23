// A Hold match as it crosses the wire: one host state stepped by dom_rules (the authority) and one guest that
// only ever reads the host's `{ t: 'dom', d }` snapshots, through the same checks the game uses on receipt
// (net_validate.js cleanMsg + senderOk, then dom_wire.domState). The two must agree on every field the wire
// carries through a capture, a flip and the winning score tick.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, encode, noteKill, verdict, PHASE } from '../src/dom_rules.js';
import { domPayload, domState } from '../src/dom_wire.js';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { HOLD } from '../src/config_hold.js';

const POINTS = [[0, 0, -30], [0, 0, 0], [0, 0, 30]];
const RULES = { limit: 3, dur: 120 };
const HOST = 3, GUEST = 4;
const DT = HOLD.step;
const WIRE = ['cap', 'owner', 'flip', 'score', 'kills', 'phase', 'win', 'us'];
const roster = { get: () => null };

const at = (id, team, pt, alive = true) => ({ id, team, alive, x: POINTS[pt][0], z: POINTS[pt][2] });

// the host's side of one snapshot: encode, frame, and the relay's sender check
function send(state) {
  return { t: 'dom', d: domPayload(state), ts: 1e6 };
}

// the guest's side: validated, decoded with the match's own points and rules; null when dropped
function receive(msg) {
  const d = cleanMsg(msg);
  if (!d || !senderOk(d, HOST, roster, HOST, 'hold')) return null;
  return domState(d.d, { points: POINTS, rules: RULES });
}

// the fields the wire carries, as plain copies: what the host meant to say in a given snapshot
const snap = (s) => ({ cap: [...s.cap], owner: [...s.owner], flip: [...s.flip], score: [...s.score], kills: [...s.kills], phase: s.phase, win: s.win, us: s.us });

function agree(sent, guest, frame) {
  for (const k of WIRE) assert.deepEqual(guest[k], sent[k], `${k} at frame ${frame}`);
}

test('a guest stays in sync through a capture, a flip and the winning score tick', () => {
  const host = createState({ points: POINTS, rules: RULES });
  let guest = createState({ points: POINTS, rules: RULES });
  const seen = { capture: 0, neutralise: 0, captured: 0, win: 0 };
  let frame = 0, endAt = -1, sent = snap(host);
  // one tick of the host, then one snapshot on the wire: the guest only ever learns from those
  const tick = (inputs) => {
    step(host, inputs, DT);
    for (let k = 0; k < host.evN; k++) {
      const e = host.ev[k];
      if (e.type in seen) seen[e.type]++;
      if (e.type === 'win') { endAt = frame; assert.equal(host.phase, PHASE.over); }
    }
    if (frame % 3 === 0 || host.evN) {
      const next = receive(send(host));
      assert.ok(next, 'a well-formed snapshot is never dropped');
      guest = next;
      sent = snap(host);
    }
    agree(sent, guest, frame);
    assert.ok(guest.us <= host.us, 'a guest is never ahead of the host clock');
    frame++;
  };
  // the story, each stage stopping on the rules' own event and not on a guessed time
  const until = (fn, inputs, max = 40 / DT) => {
    for (let i = 0; i < max; i++) { tick(inputs); if (fn()) return i + 1; }
    assert.fail('stage did not finish: ' + JSON.stringify(snap(host)));
  };
  const blue = [at(1, 0, 0), at(2, 0, 0)], red = [at(11, 1, 0), at(12, 1, 0)];
  until(() => host.owner[0] === 0, blue);            // two blue players capture A
  until(() => host.owner[0] === 1, red);             // two red players take it off them (a flip)
  assert.ok(host.score[0] > 0, 'blue scored while it held A');
  until(() => host.phase === PHASE.over, red);       // red keeps it and reaches the limit
  // the story the test tells: A went neutral -> blue -> red and red won on score
  assert.ok(seen.capture >= 2, `capture events: ${seen.capture}`);
  assert.equal(seen.neutralise, 1, 'one neutralise on the way');
  assert.equal(seen.captured, 2, 'A was captured twice (blue, then red)');
  assert.equal(host.owner[0], 1, 'A ends up red');
  assert.ok(host.score[1] >= RULES.limit, 'red reached the limit');
  assert.equal(seen.win, 1);
  assert.ok(endAt > 0);
  assert.equal(guest.win, 1);
  assert.equal(guest.phase, PHASE.over);
  assert.deepEqual(guest.score, host.score);
  // after the verdict the rules freeze: a further snapshot repeats the finished state verbatim
  const before = domPayload(guest);
  step(host, [], DT);
  assert.deepEqual(domPayload(receive(send(host))), before, 'the wire repeats the finished state verbatim');
  // and a finished match produces no events at all
  assert.equal(host.evN, 0);
});

test('kills are counted per team on the wire and never score', () => {
  const host = createState({ points: POINTS, rules: RULES });
  step(host, [at(1, 0, 1)], DT);
  const score = [...host.score];
  noteKill(host, 0, 1);
  noteKill(host, 0, 1);
  noteKill(host, 1, 1); // a team kill: nothing
  noteKill(host, 1, 0);
  noteKill(host, 5, 0); // no team: nothing
  assert.deepEqual(host.kills, [2, 1]);
  assert.deepEqual(host.score, score, 'a kill does not move the score');
  const guest = receive(send(host));
  assert.deepEqual(guest.kills, [2, 1]);
  assert.deepEqual(guest.score, score);
});

test('a malformed or foreign snapshot is dropped and leaves the guest where it was', () => {
  const host = createState({ points: POINTS, rules: RULES });
  step(host, [at(1, 0, 0)], 2);
  const good = receive(send(host));
  assert.ok(good);
  const bad = [
    { t: 'dom', d: domPayload(host).slice(1), ts: 1e6 },          // 17 bytes
    { t: 'dom', d: [...domPayload(host), 0], ts: 1e6 },           // 19 bytes
    { t: 'dom', d: domPayload(host).map((b, i) => (i === 0 ? 9 : b)), ts: 1e6 }, // version 9
    { t: 'dom', d: domPayload(host).map((b, i) => (i === 5 ? 300 : b)), ts: 1e6 }, // not a byte
    { t: 'dom', d: 'snapshot', ts: 1e6 },
    { t: 'dom', d: domPayload(host) },                            // no ts: the frame is refused
  ];
  for (const msg of bad) assert.equal(receive(msg), null, JSON.stringify(msg).slice(0, 60));
  // ... and the last good snapshot is still there
  assert.deepEqual(good.cap, domState(domPayload(host), { points: POINTS, rules: RULES }).cap);
});

test('a guest cannot author one: the relay stamps the sender and only the host may speak', () => {
  const host = createState({ points: POINTS, rules: RULES });
  const msg = cleanMsg(send(host));
  assert.equal(senderOk(msg, GUEST, { get: () => ({ owner: GUEST }) }, HOST, 'hold'), false);
  assert.equal(senderOk(msg, HOST, { get: () => null }, HOST, 'hold'), true);
});

test('the clock on the wire is the host clock, and both ends read the same time left', () => {
  const host = createState({ points: POINTS, rules: RULES });
  for (let i = 0; i < 100; i++) step(host, [], DT);
  const guest = receive(send(host));
  assert.equal(guest.us, host.us);
  assert.equal(host.us, Math.round(100 * DT * 1e6));
  const left = (s) => (s.rules.durUs - s.us) / 1e6;
  assert.equal(left(guest), left(host));
  assert.equal(encode(guest).length, 18);
  assert.equal(verdict(guest), null, 'a running match has no verdict');
});
