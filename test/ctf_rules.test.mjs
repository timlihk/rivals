// Capture the Flag rules core (src/ctf_rules.js) and its wire (src/ctf_wire.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, FLAG, PHASE, DRAW, EV, normRules, timeLeft, returnLeft, carrierOf, carriedBy } from '../src/ctf_rules.js';
import { encode, decode, cleanCtf, cleanBases, CTF_WIRE } from '../src/ctf_wire.js';
import { CTF } from '../src/config_ctf.js';

const BASES = [[-30, 0, 0], [30, 0, 0]];
const mk = (rules = { caps: 3, dur: 300 }) => createState({ bases: BASES, rules });
const P = (id, team, x, z, o = {}) => ({ id, team, alive: true, can: true, x, y: 0, z, ...o });
const DT = CTF.step;
const types = (st) => st.ev.slice(0, st.evN).map((e) => e.type);

test('normRules: defaults and limits', () => {
  assert.deepEqual(normRules({}), { caps: CTF.caps, dur: CTF.duration, ot: CTF.overtime, durUs: CTF.duration * 1e6, otUs: CTF.overtime * 1e6 });
  assert.equal(normRules({ caps: 0 }).caps, CTF.caps);
  assert.equal(normRules({ caps: CTF.capsMax + 1 }).caps, CTF.caps);
  assert.equal(normRules({ caps: 5, dur: 5 }).dur, CTF.duration, 'too short a match falls back');
  assert.equal(normRules({ ot: 0 }).otUs, 0);
});

test('an enemy touching the home flag takes it; a team-mate does not', () => {
  const st = mk();
  step(st, [P(1, 1, -30.5, 0.4), P(2, 0, -29.8, 0)], DT);
  assert.equal(st.flags[0].s, FLAG.carried);
  assert.equal(st.flags[0].by, 1);
  assert.deepEqual(types(st), ['take']);
  assert.equal(carrierOf(st, 0), 1);
  assert.equal(carriedBy(st, 1), 0);
  assert.equal(st.flags[1].s, FLAG.home, 'the red flag is not touched by red');
});

test('out of reach, dead, protected or piloting players do not take a flag', () => {
  const st = mk();
  step(st, [P(1, 1, -30 + CTF.touch + 0.1, 0), P(3, 1, -30, 0, { alive: false }), P(4, 1, -30, 0, { can: false }), P(5, 1, -30, 0, { y: CTF.touchDy + 0.5 })], DT);
  assert.equal(st.flags[0].s, FLAG.home);
  assert.equal(st.evN, 0);
});

test('the carrier scores at its own base only while its own flag is home', () => {
  const st = mk();
  step(st, [P(1, 1, -30, 0)], DT); // red takes blue's flag
  step(st, [P(1, 1, 10, 0), P(2, 0, 30, 0)], DT); // blue takes red's flag meanwhile
  assert.equal(st.flags[1].s, FLAG.carried);
  step(st, [P(1, 1, 30, 0), P(2, 0, 0, 0)], DT); // red at home, its own flag is away: no score
  assert.equal(st.score[1], 0);
  assert.equal(st.flags[0].s, FLAG.carried);
  // blue's carrier dies: red's flag drops; red touches it: home; then the red carrier scores at once
  step(st, [P(1, 1, 30, 0), P(2, 0, 0, 0, { alive: false })], DT);
  assert.equal(st.flags[1].s, FLAG.dropped);
  step(st, [P(1, 1, 30, 0), P(6, 1, 0.5, 0)], DT);
  assert.equal(st.flags[1].s, FLAG.home);
  // the return and the waiting carrier's capture happen in the same tick
  assert.deepEqual(types(st), ['return', 'capture']);
  assert.equal(st.score[1], 1);
  assert.equal(st.flags[0].s, FLAG.home);
  assert.equal(st.flags[0].ev, EV.capture);
  assert.equal(st.flags[0].evId, 1);
});

test('a dropped flag: the enemy picks it up, a defender returns it, and it returns by itself in time', () => {
  const st = mk();
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, -10, 3, { alive: false })], DT);
  assert.equal(st.flags[0].s, FLAG.dropped);
  assert.deepEqual([st.flags[0].x, st.flags[0].z], [-10, 3], 'drops where the carrier fell');
  assert.ok(Math.abs(returnLeft(st, 0) - CTF.returnTime) < 0.01);
  step(st, [P(7, 1, -10.5, 3)], DT); // another red picks it up
  assert.equal(st.flags[0].s, FLAG.carried);
  assert.equal(st.flags[0].ev, EV.pick);
  step(st, [P(7, 1, -5, 0, { alive: false })], DT);
  // both touch the same tick: the defender's return wins
  step(st, [P(8, 1, -5, 0), P(2, 0, -5.2, 0)], DT);
  assert.equal(st.flags[0].s, FLAG.home);
  assert.equal(st.flags[0].ev, EV.ret);
  assert.equal(st.flags[0].evId, 2);
  // timed return
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, 0, 0, { alive: false })], DT);
  const n = Math.ceil(CTF.returnTime / DT) + 1;
  let auto = false;
  for (let i = 0; i < n; i++) { step(st, [], DT); if (types(st).includes('return')) auto = true; }
  assert.ok(auto);
  assert.equal(st.flags[0].s, FLAG.home);
  assert.equal(st.flags[0].ev, EV.auto);
});

test('a carrier who disconnects (no input) drops the flag where it was', () => {
  const st = mk();
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, -20, 1)], DT);
  step(st, [P(2, 0, 25, 0)], DT); // id 1 is gone from the inputs
  assert.equal(st.flags[0].s, FLAG.dropped);
  assert.deepEqual([st.flags[0].x, st.flags[0].z], [-20, 1]);
  assert.equal(st.flags[0].evId, 1);
});

test('place() moves the dropped flag to the ground, and null (water) sends it home', () => {
  const st = mk();
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, -20, 0, { alive: false })], DT, (x, y, z) => [x + 1, -2, z]);
  assert.deepEqual([st.flags[0].x, st.flags[0].y], [-19, -2]);
  const s2 = mk();
  step(s2, [P(1, 1, -30, 0)], DT);
  step(s2, [P(1, 1, -20, 0, { alive: false })], DT, () => null);
  assert.equal(s2.flags[0].s, FLAG.home);
  assert.deepEqual(types(s2), ['drop', 'return']);
});

test('first to the capture limit wins; the clock decides, a tie goes to overtime and then a draw', () => {
  const st = mk({ caps: 1, dur: 300 });
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, 30, 0)], DT);
  assert.equal(st.phase, PHASE.over);
  assert.equal(st.win, 1);
  assert.ok(types(st).includes('win'));
  step(st, [P(2, 0, 30, 0)], DT);
  assert.equal(st.evN, 0, 'a finished match changes nothing');

  const t = mk({ caps: 3, dur: 60, ot: 30 });
  for (let i = 0; i < 60 / DT + 2; i++) step(t, [], DT);
  assert.equal(t.phase, PHASE.overtime);
  assert.ok(timeLeft(t) <= 30 && timeLeft(t) > 29);
  // overtime: the next capture wins
  step(t, [P(2, 0, 30, 0)], DT);
  step(t, [P(2, 0, -30, 0)], DT);
  assert.equal(t.win, 0);

  const d = mk({ caps: 3, dur: 60, ot: 10 });
  for (let i = 0; i < 70 / DT + 4; i++) step(d, [], DT);
  assert.equal(d.phase, PHASE.over);
  assert.equal(d.win, DRAW);

  const lead = mk({ caps: 3, dur: 60 });
  step(lead, [P(2, 0, 30, 0)], DT); step(lead, [P(2, 0, -30, 0)], DT);
  for (let i = 0; i < 60 / DT + 2; i++) step(lead, [], DT);
  assert.equal(lead.win, 0, 'more captures at the clock win');
});

test('wire: encode / decode round trip, and the boundary check refuses bad lists', () => {
  const st = mk({ caps: 5, dur: 300 });
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, -12.345, 2.5), P(2, 0, 30, 0)], DT);
  step(st, [P(1, 1, -12.345, 2.5, { alive: false }), P(2, 0, 30, 0)], DT);
  const w = encode(st);
  assert.equal(w.length, CTF_WIRE.len);
  const back = decode(w, { bases: BASES, rules: { caps: 5, dur: 300 } });
  assert.deepEqual(encode(back), w, 're-encoding a decoded state gives the same list');
  assert.equal(back.flags[0].s, FLAG.dropped);
  assert.ok(Math.abs(back.flags[0].x + 12.35) < 0.01);
  assert.equal(back.flags[1].by, 2);
  assert.ok(Math.abs(returnLeft(back, 0) - returnLeft(st, 0)) < 0.002);
  assert.equal(cleanCtf(null), null);
  assert.equal(cleanCtf(w.slice(0, 10)), null);
  const bad = (i, v) => { const c = w.slice(); c[i] = v; return cleanCtf(c); };
  assert.equal(bad(0, 2), null, 'version');
  assert.equal(bad(1, 9), null, 'phase');
  assert.equal(bad(3, 256), null, 'score');
  assert.equal(bad(6, 7), null, 'flag state');
  assert.equal(bad(8, 1.5), null, 'non-integer position');
  assert.equal(bad(8, 1e9), null, 'position out of range');
  assert.equal(bad(15, 1) && bad(16, 0), null, 'carried with no carrier');
  assert.notEqual(cleanCtf(w), null);
  assert.deepEqual(cleanBases([[1, 2, 3], [4, 5, 6]]), [[1, 2, 3], [4, 5, 6]]);
  assert.equal(cleanBases([[1, 2, 3]]), null);
  assert.equal(cleanBases([[1, 2, NaN], [4, 5, 6]]), null);
  assert.equal(cleanBases([[1, 2, 3], [4, 5, 1e9]]), null);
});

test('a scripted match: the seq counter moves once per flag event, step allocates no events when quiet', () => {
  const st = mk({ caps: 2, dur: 600 });
  const seq0 = st.flags[0].seq;
  for (let i = 0; i < 100; i++) step(st, [P(1, 1, 0, 0), P(2, 0, 0, 5)], DT);
  assert.equal(st.flags[0].seq, seq0);
  const pool = st.ev.length;
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, 30, 0)], DT);
  step(st, [P(1, 1, -30, 0)], DT);
  step(st, [P(1, 1, 30, 0)], DT);
  assert.equal(st.win, 1);
  assert.equal(st.flags[0].seq, seq0 + 4, 'take, capture, take, capture');
  assert.equal(st.ev.length, pool, 'the event pool did not grow');
});
