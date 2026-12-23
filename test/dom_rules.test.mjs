// Hold mode rules core (src/dom_rules.js): capture, flip, decay, score, clock, events, wire format.
// The rules are pure logic: no DOM, no three.js, no network. Player ids here are combatant ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createState, step, noteKill, pointStatus, anchors, verdict, encode, decode, pointInfo,
  normRules, normPoints, PT_NAMES, PHASE, WIRE_BYTES, WIRE_VERSION,
} from '../src/dom_rules.js';
import { DOM } from '../src/dom_config.js';

const DT = 1 / 30;
const PTS = [[0, 0, -30], [0, 0, 0], [0, 0, 30]];   // A, B, C
const FAR = { x: 400, z: 400 };
const near = (pt) => ({ x: PTS[pt][0], z: PTS[pt][2] });

const mk = (rules) => createState({ points: PTS, rules });
const fighter = (id, team, pt, alive = true) => (pt === null
  ? { id, team, alive, x: FAR.x, z: FAR.z }
  : { id, team, alive, ...near(pt) });

// step until `done(state)` or `max` steps; every event seen is collected as "type:team:pt:ids"
function run(state, inputs, done, max = 40000) {
  const seen = [];
  const types = [];
  let n = 0;
  while (!done(state) && n < max) {
    step(state, inputs, DT);
    n++;
    for (let i = 0; i < state.evN; i++) {
      const e = state.ev[i];
      seen.push(`${e.type}:${e.team}:${e.pt}:${e.ids.join('/')}`);
      types.push(e.type);
    }
  }
  return { steps: n, t: state.us / 1e6, events: seen, types };
}
const owned = (pt, team) => (s) => s.owner[pt] === team;

test('createState starts neutral with no owner and no score', () => {
  const s = mk();
  assert.deepEqual(s.cap, [0, 0, 0]);
  assert.deepEqual(s.owner, [-1, -1, -1]);
  assert.deepEqual(s.score, [0, 0]);
  assert.deepEqual(s.kills, [0, 0]);
  assert.equal(s.phase, PHASE.live);
  assert.equal(s.win, -1);
  assert.equal(s.us, 0);
  assert.equal(s.evN, 0);
  assert.equal(verdict(s), null);
  assert.deepEqual(PT_NAMES, ['A', 'B', 'C']);
  for (let i = 0; i < DOM.points; i++) assert.equal(pointStatus(s, i), 'neutral');
});

test('normRules and normPoints fall back to the config for anything unusable', () => {
  assert.deepEqual(normRules(), { limit: DOM.limit, dur: DOM.duration, durUs: DOM.duration * 1e6 });
  assert.equal(normRules({ limit: 100, dur: 300 }).limit, 100);
  assert.equal(normRules({ limit: 0 }).limit, DOM.limit);
  assert.equal(normRules({ limit: 999 }).limit, DOM.limit, 'a limit must fit in the snapshot byte');
  assert.equal(normRules({ dur: 5 }).dur, DOM.duration, 'implausibly short matches are ignored');
  const p = normPoints([[1, 2, 3], [4, 5], null]);
  assert.deepEqual(p[0], [1, 2, 3]);
  assert.deepEqual(p[2], [0, 0, 30], 'a missing point keeps the default shape');
  assert.equal(normPoints(undefined).length, 3);
});

test('one player captures a neutral point in 8 s and the event names them', () => {
  const s = mk();
  const blue = [fighter(1, 0, 1), fighter(2, 1, null)];
  const r = run(s, blue, owned(1, 0));
  assert.ok(Math.abs(r.t - DOM.capTime) < 0.1, `captured at ${r.t}s, wanted ${DOM.capTime}s`);
  assert.equal(pointStatus(s, 1), 'blue');
  assert.ok(r.events.includes('captured:0:1:1'), `events: ${r.events.join(' ')}`);
});

test('more players inside capture faster: 2 = 1.6x, 3+ = 2x', () => {
  const timed = (n) => {
    const s = mk();
    const inputs = [];
    for (let i = 0; i < n; i++) inputs.push(fighter(i + 1, 0, 1));
    return run(s, inputs, owned(1, 0)).t;
  };
  assert.ok(Math.abs(timed(1) - 8) < 0.1, `1 player: ${timed(1)}`);
  assert.ok(Math.abs(timed(2) - 8 / 1.6) < 0.1, `2 players: ${timed(2)}`);
  assert.ok(Math.abs(timed(3) - 4) < 0.1, `3 players: ${timed(3)}`);
  assert.ok(Math.abs(timed(5) - 4) < 0.1, 'a fifth player does not speed it up further');
});

test('equal numbers inside freeze the progress; the side with more still moves it', () => {
  const s = mk();
  const two = [fighter(1, 0, 1), fighter(2, 1, 1)];
  for (let i = 0; i < 60; i++) step(s, two, DT);
  assert.equal(s.cap[1], 0, 'one against one does not move a neutral point');
  assert.equal(pointStatus(s, 1), 'neutral');
  const t0 = s.us / 1e6;
  const r = run(s, [...two, fighter(3, 1, 1)], owned(1, 1));
  assert.ok(r.types.includes('capture'), 'the team with more players takes over');
  assert.ok(Math.abs(r.t - t0 - DOM.capTime) < 0.15, 'and takes the usual 8 s, from zero');
});

test('a flip takes 12 s: 6 s to neutralise, 6 s to the new owner; one neutralise event', () => {
  const s = mk();
  run(s, [fighter(1, 0, 1)], owned(1, 0));
  const t0 = s.us / 1e6;
  const r = run(s, [fighter(2, 1, 1)], owned(1, 1));
  assert.ok(Math.abs(r.t - t0 - DOM.flipTime) < 0.1, `flip took ${(r.t - t0).toFixed(2)}s`);
  assert.deepEqual(r.types.filter((t) => t === 'neutralise').length, 1);
  assert.equal(pointStatus(s, 1), 'red');
});

test('the neutralise moment is half way through a flip', () => {
  const s = mk();
  run(s, [fighter(1, 0, 1)], owned(1, 0));
  const t0 = s.us / 1e6;
  let neutralT = null;
  for (let i = 0; i < 1000 && neutralT === null; i++) {
    step(s, [fighter(2, 1, 1)], DT);
    for (let k = 0; k < s.evN; k++) if (s.ev[k].type === 'neutralise' && neutralT === null) neutralT = s.us / 1e6 - t0;
    if (neutralT === null && s.owner[1] === -1) neutralT = s.us / 1e6 - t0; // fallback: owner flag
  }
  assert.ok(neutralT !== null && Math.abs(neutralT - DOM.flipTime / 2) < 0.15, `neutralised at ${neutralT}s`);
});

test('an empty point decays back to its owner, and a neutral point decays to nobody', () => {
  const s = mk();
  for (let i = 0; i < 120; i++) step(s, [fighter(1, 0, 1)], DT); // 4 s of blue: halfway
  const half = s.cap[1];
  assert.ok(Math.abs(half - 0.5) < 0.03, `half way: ${half}`);
  const t1 = s.us / 1e6;
  const down = run(s, [], (st) => st.cap[1] === 0);
  assert.ok(Math.abs(down.t - t1 - 8) < 0.15, `decay from 0.5 took ${(down.t - t1).toFixed(2)}s (8 s at half speed)`);
  assert.equal(pointStatus(s, 1), 'neutral');
  // now blue owns it, red pushes for 3 s, then everybody leaves: progress goes back to blue
  run(s, [fighter(1, 0, 1)], owned(1, 0));
  for (let i = 0; i < 90; i++) step(s, [fighter(2, 1, 1)], DT);
  const pushed = s.cap[1];
  assert.ok(pushed < 1 && s.owner[1] === 0, 'blue still owns the pushed point');
  const t2 = s.us / 1e6;
  const back = run(s, [], (st) => st.cap[1] === 1);
  assert.ok(Math.abs(back.t - t2 - 6) < 0.2, `restoring took ${(back.t - t2).toFixed(2)}s`);
  assert.equal(pointStatus(s, 1), 'blue');
});

test('score: one owned point gives 1 per 3 s, all three give double', () => {
  const one = mk();
  const three = mk();
  const blueOne = [fighter(1, 0, 1)];
  const blueAll = [fighter(1, 0, 0), fighter(2, 0, 1), fighter(3, 0, 2)];
  // 8 s to capture then 30 s of holding = 10 score ticks
  for (let i = 0; i < 30 * 38; i++) { step(one, blueOne, DT); step(three, blueAll, DT); }
  assert.deepEqual(one.owner, [-1, 0, -1]);
  assert.deepEqual(three.owner, [0, 0, 0]);
  assert.equal(one.score[0], 10, `one point: ${one.score[0]}`);
  assert.equal(three.score[0], 3 * DOM.allPointsMul * 10, `all three: ${three.score[0]}`);
  assert.deepEqual(one.score[1], 0);
  assert.ok(Math.abs(one.us / 1e6 - 38) < 0.05);
});

test('kills are counted for the killer but never score', () => {
  const s = mk();
  noteKill(s, 0, 1);
  noteKill(s, 0, 1);
  noteKill(s, 1, 0);
  noteKill(s, 1, 1);   // suicide: nothing
  noteKill(s, -1, 0);  // no team: nothing
  assert.deepEqual(s.kills, [2, 1]);
  assert.deepEqual(s.score, [0, 0]);
  for (let i = 0; i < 60; i++) step(s, [], DT);
  assert.deepEqual(s.score, [0, 0]);
});

test('events: capture start, contest on the rising edge, captured with the ids inside', () => {
  const s = mk();
  const blue = [fighter(1, 0, 1), fighter(2, 0, 1)];
  const red = [fighter(3, 1, 1)];
  const r = run(s, [...blue, ...red], owned(1, 0), 4000);
  assert.equal(r.types[0], 'capture', 'the push starts with a capture event');
  assert.equal(r.types[1], 'contest', 'both teams inside is a contest');
  assert.equal(r.types.filter((t) => t === 'contest').length, 1, 'the contest edge is not repeated');
  const cap = r.events.find((e) => e.startsWith('captured'));
  assert.equal(cap, 'captured:0:1:1/2', 'both blue players are credited');
});

test('lead, 75 % warning and match point fire once each', () => {
  const s = mk({ limit: 40 });
  const blue = [fighter(1, 0, 1)];
  const types = [];
  for (let i = 0; i < 30 * 140; i++) {
    step(s, blue, DT);
    for (let k = 0; k < s.evN; k++) types.push(s.ev[k].type);
    if (s.phase !== PHASE.live) break;
  }
  assert.equal(types.filter((t) => t === 'lead').length, 1);
  assert.equal(types.filter((t) => t === 'close').length, 1);
  assert.equal(types.filter((t) => t === 'matchpoint').length, 1);
  assert.equal(types[types.length - 1], 'win');
  assert.equal(s.win, 0);
  assert.equal(verdict(s).win, 0);
  assert.ok(s.score[0] >= 40);
});

test('reaching the score limit ends the match and freezes the points', () => {
  const s = mk({ limit: 4 });
  const blue = [fighter(1, 0, 0), fighter(2, 0, 1), fighter(3, 0, 2)];
  const r = run(s, blue, (st) => st.phase === PHASE.over);
  assert.equal(s.win, 0);
  assert.deepEqual(s.score, [6, 0], 'three points give double, so the first tick already wins');
  assert.ok(r.types.includes('win'));
  const frozen = encode(s).slice();
  for (let i = 0; i < 300; i++) step(s, blue, DT);
  assert.deepEqual(encode(s).slice(), frozen, 'a finished match does not move');
  assert.equal(s.evN, 0);
});

test('the clock decides: higher score wins, both level goes to sudden death and the next capture wins', () => {
  const decided = mk({ dur: 30 });
  decided.score[0] = 5;
  decided.score[1] = 3;
  run(decided, [], (st) => st.phase === PHASE.over);
  assert.equal(decided.phase, PHASE.over);
  assert.equal(decided.win, 0);

  const tied = mk({ dur: 30 });
  tied.score[0] = 4;
  tied.score[1] = 4;
  const r1 = run(tied, [], (st) => st.phase !== PHASE.live);
  assert.equal(tied.phase, PHASE.sudden);
  assert.ok(r1.types.includes('sudden'));
  const before = [...tied.score];
  run(tied, [fighter(1, 1, 2)], (st) => st.phase === PHASE.over);
  assert.equal(tied.win, 1, 'red captured C first in sudden death');
  assert.deepEqual(tied.score, before, 'the score is frozen in sudden death');
  const sudden = run(tied, [], (st) => false, 10);
  assert.ok(sudden.types.length === 0);
});

test('a tie at the score limit in the same tick goes to sudden death, not to award order', () => {
  const s = mk({ limit: 2 });
  s.score = [1, 1];
  s.owner = [0, -1, 1];      // blue holds A, red holds C: both gain 1 on the next tick
  s.cap = [1, 0, -1];
  s.us = 0;
  run(s, [], (st) => st.phase !== PHASE.live, 400);
  assert.equal(s.phase, PHASE.sudden);
  assert.deepEqual(s.score, [2, 2]);
});

test('dead, teamless and malformed inputs never capture', () => {
  const s = mk();
  const inputs = [
    { id: 1, team: 0, alive: false, ...near(1) },
    { id: 2, team: -1, alive: true, ...near(1) },
    { id: 3, team: 7, alive: true, ...near(1) },
    { id: 4, team: 0, alive: true, x: NaN, z: 0 },
    { id: 5, team: 0 },
    null,
  ];
  for (let i = 0; i < 300; i++) step(s, inputs, DT);
  assert.deepEqual(s.owner, [-1, -1, -1]);
  assert.equal(s.cap[1], 0);
  for (let i = 0; i < 120; i++) step(s, [fighter(1, 0, 1, false)], DT);
  assert.equal(s.cap[1], 0, 'a dead player is ignored');
});

test('anchors: owned points only, and not one an enemy is pushing', () => {
  const s = mk();
  s.owner = [0, 0, 1];
  s.cap = [1, 1, -1];
  assert.deepEqual(anchors(s, 0).map((a) => a.name), ['A', 'B']);
  assert.deepEqual(anchors(s, 0)[0], { pt: 0, name: 'A', x: 0, y: 0, z: -30 });
  assert.deepEqual(anchors(s, 1).map((a) => a.name), ['C']);
  assert.deepEqual(anchors(s, -1), []);
  s.by = [1, -1, -1];             // red is pushing A
  assert.deepEqual(anchors(s, 0).map((a) => a.name), ['B']);
});

test('pointInfo gives the bots the point state they need, reusing the array', () => {
  const s = mk();
  const out = [];
  pointInfo(s, out);
  assert.deepEqual(out, [
    { x: 0, z: -30, owner: -1, contested: false, by: -1, progress: 0, blue: 0, red: 0 },
    { x: 0, z: 0, owner: -1, contested: false, by: -1, progress: 0, blue: 0, red: 0 },
    { x: 0, z: 30, owner: -1, contested: false, by: -1, progress: 0, blue: 0, red: 0 },
  ]);
  const first = out[0];
  for (let i = 0; i < 30; i++) step(s, [fighter(1, 0, 1), fighter(2, 1, 1)], DT);
  pointInfo(s, out);
  assert.equal(out[0], first, 'the point objects are reused');
  assert.equal(out[1].contested, true);
  assert.equal(out[1].by, -1, 'an even contest does not move the point');
});

test('encode/decode: 18 bytes, version byte, lossless round trip', () => {
  assert.equal(WIRE_BYTES, 18);
  assert.ok(WIRE_BYTES <= 24, 'three points plus scores fit in 24 bytes');
  const fresh = mk();
  const bytes = encode(fresh);
  assert.equal(bytes.length, WIRE_BYTES);
  assert.equal(bytes[0], WIRE_VERSION);
  assert.deepEqual(decode(bytes, { points: PTS }), fresh, 'a fresh state survives exactly');
  // a match in progress, then a round trip: every field the wire carries is exact
  const s = mk({ limit: 40, dur: 300 });
  const blue = [fighter(1, 0, 0), fighter(2, 0, 1), fighter(3, 0, 2), fighter(4, 1, null)];
  for (let i = 0; i < 30 * 47; i++) step(s, blue, DT);
  const copy = decode(encode(s), { points: PTS, rules: { limit: 40, dur: 300 } });
  for (const k of ['cap', 'owner', 'flip', 'score', 'kills', 'phase', 'win', 'us']) {
    assert.deepEqual(copy[k], s[k], k);
  }
  assert.deepEqual(encode(copy).slice(), encode(s).slice(), 're-encoding gives the same bytes');
  assert.deepEqual(copy.points, PTS);
});

test('decode refuses a bad version, a short buffer or impossible values', () => {
  const s = mk();
  const bytes = encode(s);
  const wrong = bytes.slice();
  wrong[0] = WIRE_VERSION + 1;
  assert.equal(decode(wrong), null);
  assert.equal(decode(bytes.slice(0, WIRE_BYTES - 1)), null);
  assert.equal(decode(null), null);
  const owner = bytes.slice();
  owner[12] = 0b111111; // owner code 3 for every point is not a team
  assert.equal(decode(owner), null);
  const phase = bytes.slice();
  phase[11] = 0b111111;
  assert.equal(decode(phase), null);
});

test('deterministic: two identical states stepped with the same inputs stay identical', () => {
  const inputs = [
    fighter(1, 0, 0), fighter(2, 0, 1), fighter(3, 1, 1), fighter(4, 1, 2), fighter(5, 1, null),
  ];
  const a = mk({ limit: 40 });
  const b = mk({ limit: 40 });
  for (let i = 0; i < 30 * 60; i++) {
    const moved = inputs.map((p, k) => ({ ...p, x: p.x + Math.sin(i * 0.01 + k) * 0.3 }));
    step(a, moved, DT);
    step(b, moved.map((p) => ({ ...p })), DT);
    assert.equal(a.evN, b.evN);
    for (let k = 0; k < a.evN; k++) {
      assert.equal(a.ev[k].type, b.ev[k].type);
      assert.equal(a.ev[k].team, b.ev[k].team);
      assert.deepEqual(a.ev[k].ids, b.ev[k].ids);
    }
  }
  assert.deepEqual({ ...a, ev: 0 }, { ...b, ev: 0 });
});

test('step reuses its own arrays: no per-tick allocation of state containers', () => {
  const s = mk();
  const inputs = [fighter(1, 0, 1), fighter(2, 1, 1)];
  const refs = { cap: s.cap, owner: s.owner, flip: s.flip, score: s.score, kills: s.kills, ev: s.ev, inside0: s.inside[0][0], count0: s.count[0] };
  for (let i = 0; i < 500; i++) step(s, inputs, DT);
  for (const k of Object.keys(refs)) {
    const now = k === 'inside0' ? s.inside[0][0] : k === 'count0' ? s.count[0] : s[k];
    assert.equal(now, refs[k], `${k} is the same array every tick`);
  }
  assert.equal(s.ev.length, DOM.evPool);
});

test('a full 8-minute scripted match runs to the clock and gives the right winner', () => {
  const s = mk();                       // 150 points, 480 s
  const blue = [0, 1, 2, 3].map((i) => ({ id: 10 + i, team: 0, alive: true, x: 0, z: -30 }));
  const red = [0, 1, 2, 3].map((i) => ({ id: 20 + i, team: 1, alive: true, x: 400, z: 400 }));
  const TAKEOVER = 240;                  // red takes A over half way through
  let types = [];
  let endedAt = null;
  for (let i = 0; i < 30 * 500 && s.phase === PHASE.live; i++) {
    const t = s.us / 1e6;
    const swap = t >= TAKEOVER;
    const inputs = swap ? [...blue.map((p) => ({ ...p, x: 400, z: 400 })), ...red.map((p) => ({ ...p, x: 0, z: -30 }))] : [...blue, ...red];
    step(s, inputs, DT);
    for (let k = 0; k < s.evN; k++) types.push(s.ev[k].type);
    if (s.phase !== PHASE.live && endedAt === null) endedAt = s.us / 1e6;
  }
  assert.equal(s.phase, PHASE.over);
  assert.ok(endedAt !== null && Math.abs(endedAt - DOM.duration) < 1.5, `ended at ${endedAt}s`);
  assert.equal(s.win, 0, 'blue scored a few seconds earlier and stays ahead');
  assert.ok(s.score[0] < DOM.limit && s.score[1] < DOM.limit, `scores ${s.score}`);
  assert.ok(s.score[0] - s.score[1] >= 1 && s.score[0] - s.score[1] <= 3, `margin ${s.score}`);
  assert.equal(types[types.length - 1], 'win');
  assert.equal(s.owner[0], 1, 'red held A at the end');
  assert.ok(s.kills.every((k) => k === 0), 'nobody was killed');
});

test('micro-benchmark: step() with 8 players', (t) => {
  const s = mk();
  const inputs = [];
  for (let i = 0; i < 8; i++) {
    const team = i < 4 ? 0 : 1;
    const pt = i % 3;
    inputs.push({ id: i + 1, team, alive: true, x: PTS[pt][0], z: PTS[pt][2] });
  }
  const N = 60000;
  for (let i = 0; i < 2000; i++) step(s, inputs, DT);      // warm up, JIT, heap
  const t0 = performance.now();
  for (let i = 0; i < N; i++) step(s, inputs, DT);
  const ns = ((performance.now() - t0) * 1e6) / N;
  t.diagnostic(`step(): ${ns.toFixed(0)} ns per step, 8 players, 3 points`);
  assert.ok(ns < 20000, `step() must stay cheap (${ns.toFixed(0)} ns)`);
});
