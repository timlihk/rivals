// Forward respawns (src/spawn_forward.js, src/mode_tdm_spawn.js). Small maps and a compact duel zone stay
// on today's base picker (same points, same random stream). A large map with far-apart ends, after the first
// life, lands 45-70 m from the fight on the own side, unseen, at least 25 m from enemies, and rotates through
// three points on different bearings; with fewer safe points it falls back to the base.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';

const { MAPS, MAP_ORDER } = await loadMaps();
const { TdmSpawnPart, seeded } = await import('../src/mode_tdm_spawn.js');
const { TEAM } = await import('../src/config_team.js');
const { teamSpawnSet } = await import('../src/maps.js');
const { pickSpawn } = await import('../src/spawn_pick.js');
const { endsApart, fightFront, forwardPick, teamCentre } = await import('../src/spawn_forward.js');
const { Roster, LOCAL_ID, BOT_ID0 } = await import('../src/combatants.js');

// the Nam Wai / Hillside School duel-zone swap installs itself on TdmSpawnPart a microtask later
await new Promise((resolve) => {
  const timer = setInterval(() => { if (TdmSpawnPart.prototype._nwZone) { clearInterval(timer); resolve(); } }, 5);
  setTimeout(() => { clearInterval(timer); resolve(); }, 200);
});

const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = Math.abs(a - b) % TAU; return d > Math.PI ? TAU - d : d; };
const flat = (x, y, z) => ({ x, z, h: y });

const ent = (o = {}) => ({
  body: { x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0 }, yaw: 0, hp: 100, alive: o.alive ?? true, life: o.life ?? 1,
  protectedUntil: 0, remote: false, diff: null, frozen: false,
  reset(x, y, z, yaw) { this.body.x = x; this.body.y = y; this.body.z = z; this.yaw = yaw; this.hp = 100; this.alive = true; this.life++; },
});

// others: [id, team, x, z]
function game(map, others, nav = { nodeAt: flat }) {
  const R = new Roster();
  R.reset(LOCAL_ID);
  const g = Object.create(TdmSpawnPart.prototype);
  Object.assign(g, { roster: R, map, time: 30, physics: { los: () => false }, nav, tdm: { spawns: [] } });
  R.add({ id: LOCAL_ID, team: 0, kind: 'local', owner: LOCAL_ID, name: 'ME', ent: ent({ alive: false }) });
  for (const [id, team, x, z] of others) R.add({ id, team, kind: 'bot', owner: LOCAL_ID, name: 'B', ent: ent({ x, z }) });
  return g;
}
const inSet = (map, team, p) => teamSpawnSet(map, team).points.some((q) => q[0] === p[0] && q[2] === p[2]);

test('fightFront: mean midpoint of the closest opposing pairs, far pairs ignored', () => {
  const a = [{ x: 0, y: 0, z: 0 }, { x: -200, y: 0, z: 0 }], b = [{ x: 10, y: 2, z: 0 }];
  const f = fightFront(a, b);
  assert.deepEqual([f.x, f.y, f.z], [5, 1, 0], 'the far blue is 200 m out, not part of the fight');
  const two = fightFront([{ x: 0, z: 0 }, { x: 0, z: 10 }], [{ x: 20, z: 0 }]);
  assert.ok(two.z > 0 && two.z < 5, 'two pairs inside the band both count');
  assert.equal(fightFront([], b), null);
  assert.equal(fightFront(a, []), null);
});

test('endsApart and teamCentre: main ends only, small maps under the gate, large over it', () => {
  for (const k of ['pier', 'bridge']) assert.ok(endsApart(MAPS[k], teamSpawnSet) < TEAM.forwardApart, k);
  for (const k of ['port', 'town', 'hkcentral', 'oceanpark', 'school']) assert.ok(endsApart(MAPS[k], teamSpawnSet) > TEAM.forwardApart, k);
  assert.ok(teamCentre(MAPS.town, 0, teamSpawnSet).x < 0, 'blue centre is on the blue end');
});

const base = { front: { x: 0, y: 1, z: 0 }, home: { x: -100, z: 0 }, enemies: [{ x: 10, y: 1, z: 0 }], mates: [], los: () => false, nodeAt: flat, id: 7 };

test('forwardPick: in the distance band, on the own side, clear of enemies, facing the fight', () => {
  for (let life = 0; life < 6; life++) {
    const p = forwardPick({ ...base, life });
    const d = Math.hypot(p[0], p[2]);
    assert.ok(d >= TEAM.forwardNear - 1e-9 && d <= TEAM.forwardFar + 1e-9, `distance ${d}`);
    assert.ok(angDiff(Math.atan2(p[2], p[0]), Math.PI) <= TEAM.forwardSide + 1e-9, 'own side of the fight');
    assert.ok(Math.hypot(p[0] - 10, p[2]) >= TEAM.forwardEnemy);
    assert.equal(p[1], 1, 'the fight level is preferred when it is walkable');
    const fx = -Math.sin(p[3]), fz = -Math.cos(p[3]);
    assert.ok(fx * (-p[0] / d) + fz * (-p[2] / d) > 0.999, 'yaw faces the fight');
  }
});

test('forwardPick: rotates through three spread points, the same on every client', () => {
  const pts = [0, 1, 2, 3, 4, 5].map((life) => forwardPick({ ...base, life }));
  const keys = new Set(pts.map((p) => `${p[0].toFixed(2)},${p[2].toFixed(2)}`));
  assert.equal(keys.size, 3, 'three points, then the cycle repeats');
  assert.deepEqual(pts[0], pts[3]);
  const three = pts.slice(0, 3);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const a = three[i], b = three[j];
    assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) >= TEAM.forwardSep, 'separated');
    assert.ok(angDiff(Math.atan2(a[2], a[0]), Math.atan2(b[2], b[0])) >= TEAM.forwardArc - 1e-9, 'different bearings');
  }
  assert.deepEqual(forwardPick({ ...base, life: 4 }), forwardPick({ ...base, life: 4 }), 'deterministic');
  const mates = [0, 1, 2].map((k) => forwardPick({ ...base, id: 100 + k, life: 0 }));
  assert.equal(new Set(mates.map((p) => p[2].toFixed(2))).size, 3, 'teammates respawning together take different points');
});

test('forwardPick: never a point an enemy sees', () => {
  const sees = (p) => p[2] > 0; // an enemy watching the whole north half
  for (let life = 0; life < 6; life++) {
    const p = forwardPick({ ...base, life, los: sees });
    if (p) assert.ok(p[2] <= 0, `seen point ${p}`);
  }
  assert.equal(forwardPick({ ...base, life: 1, los: () => true }), null, 'all seen: base spawn');
});

test('forwardPick: falls back to the base when too few safe, spread or reachable points exist', () => {
  const ring = [];
  for (let i = 0; i < 36; i++) ring.push({ x: Math.cos(i / 36 * TAU) * 57, y: 1, z: Math.sin(i / 36 * TAU) * 57 });
  assert.equal(forwardPick({ ...base, life: 1, enemies: ring }), null, 'nothing 25 m clear of an enemy');
  assert.equal(forwardPick({ ...base, life: 1, reach: () => false }), null, 'no walk to the fight');
  const ridge = (x, y, z) => (angDiff(Math.atan2(z, x), Math.PI) < 0.2 ? flat(x, y, z) : null);
  assert.equal(forwardPick({ ...base, life: 1, nodeAt: ridge }), null, 'one ridge cannot hold all three points');
  const terrace = (x, y, z) => ({ x, z, h: y + 5 });
  assert.equal(forwardPick({ ...base, life: 1, nodeAt: terrace }), null, 'a snap to another terrace is not the asked spot');
  const open = forwardPick({ ...base, life: 0 });
  const skip = forwardPick({ ...base, life: 0, reach: (p) => Math.hypot(p[0] - open[0], p[2] - open[2]) > 1 });
  assert.ok(skip && Math.hypot(skip[0] - open[0], skip[2] - open[2]) > 1, 'an unreachable ledge is skipped');
  const mate = forwardPick({ ...base, life: 0, mates: [{ x: open[0], y: 1, z: open[2] }] });
  assert.ok(Math.hypot(mate[0] - open[0], mate[2] - open[2]) >= TEAM.spawnStackDist, 'not on a teammate');
});

test('small maps: every respawn is exactly the base picker, the same random stream', () => {
  const small = MAP_ORDER.filter((k) => !MAPS[k].large);
  assert.deepEqual(small, ['pier', 'bridge'], 'pier and bridge are the maps under the "large" gate');
  for (const key of small) {
    const map = MAPS[key], set = teamSpawnSet(map, 0);
    const g = game(map, [[BOT_ID0, 0, 0, 0], [200, 1, 5, 5], [201, 1, -5, 3]]);
    const bot = g.roster.get(BOT_ID0);
    g._tdmSpawnAt(bot, set.points[0]);
    const { enemies, mates } = g._tdmSides(bot);
    const real = Math.random;
    try {
      Math.random = seeded(11);
      const got = Array.from({ length: 12 }, () => g._tdmPickSpawn(bot));
      Math.random = seeded(11);
      const want = Array.from({ length: 12 }, () => set.points[Math.max(0, pickSpawn(set.points, enemies, mates, g._tdmLos(), Math.random, { flex: set.flex }))]);
      assert.deepEqual(got, want, key);
    } finally { Math.random = real; }
  }
});

test('large map: base point for the first life, forward afterwards, base again with no fight', () => {
  const fours = [[BOT_ID0, 0, -10, 0], [101, 0, -12, 4], [102, 0, -12, -4], [200, 1, 10, 0], [201, 1, 12, 5], [202, 1, 12, -5], [203, 1, 14, 0]];
  const g = game(MAPS.town, fours);
  const me = g.roster.get(LOCAL_ID);
  for (let i = 0; i < 6; i++) assert.ok(inSet(MAPS.town, 0, g._tdmPickSpawn(me)), 'first life stays on the base');
  g._tdmSpawnAt(me, teamSpawnSet(MAPS.town, 0).points[0]);
  assert.equal(g.tdm.spawns.at(-1).fwd, undefined, 'a base spawn logs as before');
  me.ent.alive = false;
  const p = g._tdmPickSpawn(me);
  assert.equal(p.length, 4, 'a forward point');
  const d = Math.hypot(p[0], p[2]);
  assert.ok(d >= TEAM.forwardNear - 1 && d <= TEAM.forwardFar + 1 && p[0] < 0, `blue forward point ${p}`);
  g._tdmSpawnAt(me, p);
  assert.equal(me.ent.yaw, p[3], 'spawns facing the fight');
  assert.equal(g.tdm.spawns.at(-1).fwd, true, 'logged as forward');
  for (const id of [BOT_ID0, 101, 102]) g.roster.get(id).ent.alive = false;
  me.ent.alive = false;
  assert.ok(inSet(MAPS.town, 0, g._tdmPickSpawn(me)), 'no blue alive: no fight to join, base spawn');
});

test('a compact swapped zone (Nam Wai 2v2) stays on its points', () => {
  assert.equal(TdmSpawnPart.prototype._nwZone, true, 'the duel-zone swap is installed');
  const g = game(MAPS.namwai, [[BOT_ID0, 0, 0, 0], [200, 1, 10, 0], [201, 1, 12, 2]]);
  const bot = g.roster.get(BOT_ID0), zone = MAPS.namwai.duelZone.spawnsA;
  g._tdmSpawnAt(bot, zone[0]);
  for (let i = 0; i < 6; i++) {
    const q = g._tdmPickSpawn(bot);
    assert.ok(zone.some((p) => p[0] === q[0] && p[2] === q[2]), `2v2 left the compact zone: ${q}`);
  }
});

// Real-map forward respawn checks run in test/maps.test.mjs (via test/helpers/map_suites/spawn_forward_maps.mjs).
