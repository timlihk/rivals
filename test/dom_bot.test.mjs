// Bot objective choice for Hold mode (src/dom_bot.js): nearest open point, one defender, team spread,
// re-think window and hysteresis. Pure function, so every rule is checked directly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseAssignment, ROLE } from '../src/dom_bot.js';
import { BOT } from '../src/dom_config.js';

// three points in a row, 40 m apart; blue is team 0
const PTS = [{ x: 0, z: 0 }, { x: 40, z: 0 }, { x: 80, z: 0 }];
const point = (i, owner = -1, extra = {}) => ({ ...PTS[i], owner, contested: false, by: -1, ...extra });
const free = () => [point(0), point(1), point(2)];
const bot = (x, z, team = 0) => ({ id: 1, team, x, z });
const call = (o) => chooseAssignment(o);

test('goes for the nearest point the team does not own', () => {
  const pts = [point(0, 1), point(1, -1), point(2, -1)];
  assert.equal(call({ ...bot(10, 0), points: pts, mates: [], current: null, now: 0 }).pt, 0, 'an enemy point is a target');
  assert.equal(call({ ...bot(70, 0), points: pts, mates: [], current: null, now: 0 }).pt, 2);
  const all = free();
  assert.equal(call({ ...bot(35, 0), points: all, mates: [], current: null, now: 0 }).pt, 1);
  assert.equal(call({ ...bot(5, 0), points: all, mates: [], current: null, now: 0 }).pt, 0);
  const ours = [point(0, 0), point(1, -1), point(2, -1)];
  assert.equal(call({ ...bot(2, 0), points: ours, mates: [], current: null, now: 0 }).pt, 1, 'our own point is not a target');
});

test('a point already part captured is a small detour, and past the finish line it is the job', () => {
  const below = [point(0, -1, { progress: 0.4 }), point(1, -1), point(2, 1)];
  // 0.4 is under the finish line: 30 m away with 3.2 m of credit still loses to a point 10 m away
  assert.equal(call({ ...bot(30, 0), points: below, mates: [], current: null, now: 0 }).pt, 1);
  const pts = [point(0, -1, { progress: 0.6 }), point(1, -1), point(2, 1)];
  assert.equal(call({ ...bot(30, 0), points: pts, mates: [], current: null, now: 0 }).pt, 0, 'past the finish line');
  assert.equal(call({ ...bot(34, 0), points: pts, mates: [], current: null, now: 0 }).pt, 0);
  const close = [point(0, -1, { progress: 1 }), point(1, -1), point(2, 1)];
  assert.equal(call({ ...bot(20, 0), points: close, mates: [], current: null, now: 0 }).pt, 0);
  // the other team's progress is not a finish, and a full point is left for someone else
  const enemy = [point(0, -1, { progress: -0.8 }), point(1, -1), point(2, -1)];
  assert.equal(call({ ...bot(30, 0), points: enemy, mates: [], current: null, now: 0 }).pt, 1);
  const mates = [{ id: 2, pt: 0, role: ROLE.capture }, { id: 3, pt: 0, role: ROLE.capture }];
  assert.equal(call({ ...bot(30, 0), points: pts, mates, current: null, now: 0 }).pt, 1, 'the finish already has half the team');
});

test('never sends more than half the team to one point, but the last point needed takes everyone', () => {
  const pts = [point(0, -1), point(1, -1), point(2, 0)];
  const mates = [{ id: 2, pt: 0, role: ROLE.capture }, { id: 3, pt: 0, role: ROLE.capture }, { id: 4, pt: 1, role: ROLE.capture }];
  // team of 4 (three mates + me): half is 2, so point 0 is full and 1 is the next best
  assert.equal(call({ ...bot(5, 0), points: pts, mates, current: null, now: 0 }).pt, 1);
  // with only point 0 left to take, a full point still takes another bot
  const only = [point(0, -1), point(1, 0), point(2, 0)];
  assert.equal(call({ ...bot(5, 0), points: only, mates, current: null, now: 0 }).pt, 0);
  // a team of 2 may send 1 bot per point
  const two = [point(0, -1), point(1, -1), point(2, 0)];
  assert.equal(call({ ...bot(2, 0), points: two, mates: [{ id: 2, pt: 0, role: ROLE.capture }], current: null, now: 0 }).pt, 1);
});

test('one defender on an owned point an enemy is pushing', () => {
  const pts = [point(0, 0, { contested: true }), point(1, -1), point(2, 1)];
  const out = call({ ...bot(12, 0), points: pts, mates: [], current: null, now: 0 });
  assert.deepEqual(out, { pt: 0, role: ROLE.defend, at: 0, dist: 12 });
  // an enemy push with nobody standing in it, while the team holds fewer than two, is not a defend job
  const pushed = [point(0, 0, { by: 1 }), point(1, -1), point(2, 1)];
  assert.equal(call({ ...bot(12, 0), points: pushed, mates: [], current: null, now: 0 }).role, ROLE.capture);
  // the same push is defended once the team already holds two points
  const held = [point(0, 0, { by: 1 }), point(1, 0), point(2, 1)];
  assert.equal(call({ ...bot(12, 0), points: held, mates: [], current: null, now: 0 }).role, ROLE.defend);
  // a teammate already defends it: this bot goes capturing instead
  const mates = [{ id: 2, pt: 0, role: ROLE.defend }];
  assert.equal(call({ ...bot(12, 0), points: pts, mates, current: null, now: 0 }).role, ROLE.capture);
  // too far to help: somebody closer should defend, this bot takes a point
  assert.equal(call({ ...bot(BOT.defendRange + 20, 0), points: pts, mates: [], current: null, now: 0 }).role, ROLE.capture);
  // an owned point nobody is pushing is not a defence job
  assert.equal(call({ ...bot(2, 0), points: [point(0, 0), point(1, -1), point(2, 1)], mates: [], current: null, now: 0 }).role, ROLE.capture);
});

test('keeps its objective for the re-think window, then switches only with hysteresis', () => {
  const cur = { pt: 2, role: ROLE.capture, at: 10, dist: 80 };
  const pts = free();
  // inside the 2 s window: unchanged even though point 0 is much nearer now
  const held = call({ ...bot(2, 0), points: pts, mates: [], current: cur, now: 11 });
  assert.equal(held, cur);
  // 2 s later the better point wins
  assert.equal(call({ ...bot(2, 0), points: pts, mates: [], current: cur, now: 12.5 }).pt, 0);
});

test('hysteresis: switching needs BOT.switchMargin of improvement', () => {
  const pts = [point(0, 0), point(1, -1), point(2, -1)];
  // inside the margin: from (40, 50) point 1 is 50 m away and point 2 is 64 m away; 22 % closer is not enough
  const tight = call({ ...bot(40, 50), points: pts, mates: [], current: { pt: 2, role: ROLE.capture, at: 0, dist: 64 }, now: 5 });
  assert.equal(tight.pt, 2);
  // clearly better: from (40, 10) point 1 is 10 m away against 41 m for point 2, so it switches
  const swapped = call({ ...bot(40, 10), points: pts, mates: [], current: { pt: 2, role: ROLE.capture, at: 0, dist: 41 }, now: 5 });
  assert.equal(swapped.pt, 1);
  // the current target is taken over by the team: switch even inside the margin
  const taken = call({ ...bot(40, 29), points: [point(0, 0), point(1, -1), point(2, 0)], mates: [], current: { pt: 2, role: ROLE.capture, at: 0, dist: 1 }, now: 5 });
  assert.equal(taken.pt, 1);
});

test('four bots at the centre fill the near points and do not cross while their wing is short', () => {
  const pts = free();
  const take = (team, mates, id) => {
    const out = call({ id, team, x: 40, z: 0, points: pts, mates, current: null, now: 0, size: 4 });
    mates.push({ id, pt: out.pt, role: out.role });
    return out.pt;
  };
  const blue = [], red = [];
  for (let i = 0; i < 4; i++) {
    take(0, blue, i + 1);
    take(1, red, i + 10);
  }
  const count = (list, pt) => list.filter((m) => m.pt === pt).length;
  assert.deepEqual([count(blue, 0), count(blue, 1), count(blue, 2)], [2, 2, 0], 'blue: two on A, two on B, none on C');
  assert.deepEqual([count(red, 0), count(red, 1), count(red, 2)], [0, 2, 2], 'red: none on A, two on B, two on C');
});

test('a capture past the finish line pulls a bot off its objective inside the re-think window', () => {
  const pts = [point(0, -1, { progress: 0.7 }), point(1, -1), point(2, -1)];
  const cur = { pt: 1, role: ROLE.capture, at: 0, dist: 0 };
  const out = call({ ...bot(40, 0), points: pts, mates: [], current: cur, now: 1 });
  assert.equal(out.pt, 0);
  assert.equal(out.role, ROLE.capture);
});

test('a bot joins a contest the team is not winning instead of crossing to an empty wing', () => {
  const pts = [point(0, 0), point(1, -1, { contested: true, blue: 2, red: 2 }), point(2, -1)];
  const mates = [
    { id: 2, pt: 1, role: ROLE.capture },
    { id: 3, pt: 1, role: ROLE.capture },
    { id: 4, pt: 0, role: ROLE.capture },
  ];
  const out = call({ ...bot(5, 0), points: pts, mates, current: null, now: 0 });
  assert.equal(out.role, ROLE.capture);
  assert.equal(out.pt, 1, 'B is full, but that is where the other team is');
});

test('a bot already standing on the enemy wing takes it', () => {
  const out = call({ ...bot(70, 0), points: free(), mates: [], current: null, now: 0 });
  assert.equal(out.pt, 2);
});

test('a secured point is left alone while the team holds fewer than two', () => {
  const pts = [point(0, 0), point(1, -1), point(2, 1)];
  const out = call({ ...bot(2, 0), points: pts, mates: [], current: null, now: 0 });
  assert.equal(out.role, ROLE.capture);
  assert.notEqual(out.pt, 0, 'the owned point is not the job');
});

test('roams when every point is ours and nothing is threatened', () => {
  const pts = [point(0, 0), point(1, 0), point(2, 0)];
  const mates = [{ id: 2, pt: 0, role: ROLE.defend }, { id: 3, pt: 1, role: ROLE.capture }];
  const out = call({ ...bot(40, 0), points: pts, mates, current: null, now: 0 });
  assert.equal(out.role, ROLE.roam);
  assert.equal(out.pt, 2, 'the owned point with nobody on it');
});

test('no points, no team or a malformed call gives an idle roam, and nothing is mutated', () => {
  assert.deepEqual(chooseAssignment({ ...bot(0, 0), points: [], mates: [], current: null, now: 0 }), { pt: -1, role: ROLE.roam, at: 0, dist: 0 });
  assert.deepEqual(chooseAssignment({ x: 0, z: 0, team: -1, points: free(), now: 4 }), { pt: -1, role: ROLE.roam, at: 4, dist: 0 });
  const pts = free();
  const mates = [{ id: 2, pt: 0, role: ROLE.capture }];
  const before = JSON.stringify({ pts, mates });
  const a = call({ ...bot(10, 0), points: pts, mates, current: null, now: 0 });
  const b = call({ ...bot(10, 0), points: pts, mates, current: null, now: 0 });
  assert.deepEqual(a, b, 'deterministic');
  assert.equal(JSON.stringify({ pts, mates }), before, 'inputs untouched');
  assert.ok(ROLE[a.role]);
});
