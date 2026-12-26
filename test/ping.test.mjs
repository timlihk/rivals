// The team ping (src/ping.js): the wire message { t: 'mark', s, p, m, ts } at the boundary (net_validate.js
// cleanMsg / senderOk), on receipt (net_validate_play.js playable: this match, a team-mate, inside the map, at most
// PING.rate a second), who it is sent to, and the list of live markers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { playable } from '../src/net_validate_play.js';
import { Roster } from '../src/combatants.js';
import { PING, pingMsg, inMap, pingPlayable, recipients, sendOk, addPing, livePings, aimPoint } from '../src/ping.js';

const BOUNDS = { minX: -40, maxX: 40, minZ: -25, maxZ: 25 };
const MARK = { t: 'mark', s: 2, p: [3, 0.5, -4], m: 7, ts: 1000 };

// blue: 1 (this page), 2 (a friend), bot 100; red: 3 (a person), bot 101. Host: 1.
function room(me = 1) {
  const r = new Roster();
  r.reset(me);
  r.add({ id: 1, team: 0, kind: me === 1 ? 'local' : 'remote', owner: 1 });
  r.add({ id: 2, team: 0, kind: me === 2 ? 'local' : 'remote', owner: 2 });
  r.add({ id: 3, team: 1, kind: me === 3 ? 'local' : 'remote', owner: 3 });
  r.add({ id: 100, team: 0, kind: 'bot', owner: 1 });
  r.add({ id: 101, team: 1, kind: 'bot', owner: 1 });
  return r;
}
const game = (me = 1, o = {}) => ({ roster: room(me), map: { bounds: BOUNDS }, tdm: { id: 7 }, mode: 'tdm', ...o });

test('mark: a good ping passes as a new object with only its own fields', () => {
  const d = cleanMsg({ ...MARK, evil: '<b>', name: 'x', to: [3] });
  assert.deepEqual(d, MARK);
  assert.notEqual(d.p, MARK.p);
  assert.equal(cleanMsg(pingMsg(2, { x: 3, y: 0.5, z: -4 }, 7)), null, 'a message without a stamp is refused (net.send stamps it)');
  assert.deepEqual(cleanMsg({ ...pingMsg(2, { x: 3, y: 0.5, z: -4 }, 7), ts: 1000 }), MARK);
});

test('mark: a position that is not three finite numbers, and every missing or wrong field, is refused', () => {
  for (const p of [[NaN, 0, 0], [0, Infinity, 0], [0, 0, -Infinity], [1, 2], [1, 2, 3, 4], ['1', 2, 3], [1e9, 0, 0], null, undefined, 'here', { x: 1, y: 2, z: 3 }, [[1], 2, 3]]) {
    assert.equal(cleanMsg({ ...MARK, p }), null, 'p = ' + JSON.stringify(p));
  }
  for (const k of ['s', 'p', 'm', 'ts']) { const bad = { ...MARK }; delete bad[k]; assert.equal(cleanMsg(bad), null, 'without ' + k); }
  for (const [k, v] of [['s', -1], ['s', 1.5], ['s', '2'], ['s', 1e9], ['m', -1], ['m', 0.5], ['m', 'x'], ['ts', NaN], ['ts', '1']]) {
    assert.equal(cleanMsg({ ...MARK, [k]: v }), null, `${k} = ${String(v)}`);
  }
});

test('mark: a member speaks only for a combatant it owns', () => {
  const r = room(), host = 1;
  assert.ok(senderOk(MARK, 2, r, host), 'its own player');
  assert.ok(!senderOk(MARK, 3, r, host), 'an enemy posing as player 2');
  assert.ok(!senderOk({ ...MARK, s: 100 }, 2, r, host), 'a guest posing as a bot');
  assert.ok(!senderOk(MARK, 9, r, host), 'not in the room');
  assert.ok(!senderOk({ ...MARK, s: 55 }, 2, r, host), 'nobody');
});

test('inside the map: the edge counts, a step outside does not, nor does a point far under or over it', () => {
  assert.ok(inMap([0, 0, 0], BOUNDS));
  assert.ok(inMap([40, 0, 25], BOUNDS) && inMap([-40, 0, -25], BOUNDS));
  for (const p of [[40.01, 0, 0], [-40.01, 0, 0], [0, 0, 25.01], [0, 0, -25.01], [0, PING.maxY + 0.01, 0], [0, PING.minY - 0.01, 0], [NaN, 0, 0], [0, 0, Infinity], [0, 0], null]) {
    assert.equal(inMap(p, BOUNDS), false, JSON.stringify(p));
  }
  assert.equal(inMap([0, 0, 0], null), false, 'no map, no ping');
  assert.ok(inMap([0, 12, 0], { ...BOUNDS, minY: 10, maxY: 20 }) && !inMap([0, 30, 0], { ...BOUNDS, minY: 10, maxY: 20 }), 'a map with its own heights');
});

test('on receipt: a team-mate\'s ping in this match and inside the map is taken', () => {
  assert.equal(pingPlayable(MARK, game(1), 0), true);
  assert.equal(playable(MARK, game(1)), true, 'through the play gate of every in-match message');
});

test('on receipt: an enemy\'s ping never shows, whoever relayed it', () => {
  assert.equal(pingPlayable(MARK, game(3), 0), false, 'player 3 is red: blue\'s ping is not for them');
  assert.equal(playable(MARK, game(3)), false);
  assert.equal(pingPlayable({ ...MARK, s: 3 }, game(1), 0), false, 'a red ping sent to blue');
  assert.equal(pingPlayable({ ...MARK, s: 101 }, game(1), 0), false, 'a red bot');
  assert.equal(pingPlayable({ ...MARK, s: 55 }, game(1), 0), false, 'nobody in the roster');
  const noTeam = game(1); noTeam.roster.get(1).team = -1; noTeam.roster.get(2).team = -1;
  assert.equal(pingPlayable(MARK, noTeam, 0), false, 'without teams (a duel) nobody is a team-mate');
});

test('on receipt: outside the map, another match, or no match: dropped', () => {
  assert.equal(pingPlayable({ ...MARK, p: [41, 0, 0] }, game(1), 0), false);
  assert.equal(pingPlayable({ ...MARK, p: [0, 500, 0] }, game(1), 0), false);
  assert.equal(pingPlayable({ ...MARK, p: [0, 0, -26] }, game(1), 0), false);
  assert.equal(pingPlayable({ ...MARK, m: 8 }, game(1), 0), false, 'a ping of the last match');
  assert.equal(pingPlayable(MARK, game(1, { tdm: null }), 0), false, 'no team match on this page');
  assert.equal(pingPlayable(MARK, game(1, { map: null }), 0), false);
});

test('on receipt: a flood is cut to PING.rate a second after a burst of PING.burst', () => {
  const g = game(1);
  let taken = 0;
  for (let i = 0; i < 250; i++) if (pingPlayable(MARK, g, i * 10)) taken++; // 250 pings in 2.5 s
  const most = PING.burst + Math.floor(2.5 * PING.rate);
  assert.ok(taken >= PING.burst && taken <= most, `${taken} of 250 taken, at most ${most}`);
  assert.equal(pingPlayable(MARK, g, 2500), false, 'still closed right after the flood');
  assert.equal(pingPlayable(MARK, g, 2500 + 1000 / PING.rate), true, 'open again a second later');
  // the limit is each sender's own: the host's bot is not silenced by player 2's flood
  const g2 = game(1);
  for (let i = 0; i < 50; i++) pingPlayable(MARK, g2, i);
  assert.equal(pingPlayable({ ...MARK, s: 100 }, g2, 50), true);
  // and a refused message (an enemy's, one outside the map) does not use up a team-mate's allowance
  const g3 = game(1);
  for (let i = 0; i < 50; i++) pingPlayable({ ...MARK, p: [999, 0, 0] }, g3, i);
  assert.equal(pingPlayable(MARK, g3, 50), true);
});

test('who a ping is sent to: the people on the placer\'s team, never the other team, never a bot\'s owner as such', () => {
  assert.deepEqual(recipients(room(1), 1), [2]);
  assert.deepEqual(recipients(room(2), 2), [1]);
  assert.deepEqual(recipients(room(3), 3), [], 'red has no other person: nothing is sent (the host owns red\'s bot but plays blue)');
  const r = room(1); r.add({ id: 4, team: 0, kind: 'remote', owner: 4 }); r.add({ id: 5, team: 1, kind: 'remote', owner: 5 });
  assert.deepEqual(recipients(r, 1), [2, 4]);
  const duel = new Roster(); duel.reset(1); duel.add({ id: 1, team: -1, kind: 'local', owner: 1 }); duel.add({ id: 2, team: -1, kind: 'remote', owner: 2 });
  assert.deepEqual(recipients(duel, 1), [], 'no teams: nobody');
  assert.deepEqual(recipients(room(1), 55), []);
});

test('placing: at most one a second', () => {
  assert.equal(sendOk(-Infinity, 0), true);
  assert.equal(sendOk(1000, 1000 + PING.gapMs - 1), false);
  assert.equal(sendOk(1000, 1000 + PING.gapMs), true);
});

test('live markers: PING.life seconds each, one per placer, the oldest go first', () => {
  let list = addPing([], { s: 1, x: 1, y: 0, z: 1 }, 10);
  assert.equal(list.length, 1); assert.equal(list[0].until, 10 + PING.life); assert.equal(list[0].at, 10);
  const two = addPing(list, { s: 2, x: 5, y: 0, z: 5 }, 11);
  assert.equal(two.length, 2); assert.equal(list.length, 1, 'the list handed in is not changed');
  const moved = addPing(two, { s: 1, x: 9, y: 0, z: 9 }, 12);
  assert.deepEqual(moved.map((p) => [p.s, p.x]), [[2, 5], [1, 9]], 'a placer\'s new ping takes the place of the old one');
  assert.deepEqual(livePings(moved, 11 + PING.life - 0.01).map((p) => p.s), [2, 1]);
  assert.deepEqual(livePings(moved, 11 + PING.life).map((p) => p.s), [1], 'gone after its time');
  assert.deepEqual(livePings(moved, 12 + PING.life), []);
  let many = [];
  for (let i = 0; i < PING.max + 4; i++) many = addPing(many, { s: 10 + i, x: i, y: 0, z: 0 }, 1 + i * 0.01);
  assert.equal(many.length, PING.max); assert.equal(many[0].s, 10 + 4);
});

test('the aimed point: where the view ray meets the map, else the ground under its end inside the map', () => {
  const eye = { x: 0, y: 1.6, z: 0 }, ahead = { x: 0, y: 0, z: -1 };
  const wall = { raycast: (ox, oy, oz, dx, dy, dz, max, hit) => { hit.t = 12; return true; }, groundY: () => 0 };
  assert.deepEqual(aimPoint(wall, eye, ahead, BOUNDS), { x: 0, y: 1.6, z: -12 + PING.back });
  const open = { raycast: () => false, groundY: (x, y, z) => 0.25 };
  const far = aimPoint(open, eye, ahead, BOUNDS);
  assert.ok(far.z >= BOUNDS.minZ && far.z <= BOUNDS.minZ + 1 && far.y === 0.25, 'the sky ahead: the ground at the map\'s edge ' + JSON.stringify(far));
  assert.ok(inMap([far.x, far.y, far.z], BOUNDS));
  const up = aimPoint(open, eye, { x: 0, y: 1, z: 0 }, BOUNDS);
  assert.ok(up && inMap([up.x, up.y, up.z], BOUNDS), 'straight up: still a point inside the map');
  assert.equal(aimPoint(open, { x: 500, y: 0, z: 0 }, ahead, BOUNDS), null, 'from outside the map: no ping');
});
