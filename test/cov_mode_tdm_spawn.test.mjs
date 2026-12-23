// Spawn placement the other team tests miss: a puppet parked at its start, a late joiner held dead,
// a seeded spread, and a respawn that stays on the combatant's own end.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { TdmSpawnPart, seeded } = await import('../src/mode_tdm_spawn.js');
const { MAPS, teamSpawnSet } = await import('../src/maps.js');
const { TEAM } = await import('../src/config_team.js');

test('seeded is deterministic and stays inside 0..1', () => {
  const a = seeded(99), b = seeded(99), c = seeded(100);
  const sa = [a(), a(), a()], sb = [b(), b(), b()];
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, [c(), c(), c()]);
  for (const x of sa) assert.ok(x >= 0 && x < 1);
  assert.deepEqual([seeded(0)(), seeded(0)()], [seeded(0)(), seeded(0)()]);
});

function ent() {
  return {
    alive: true, life: 2, hp: 100, remote: false, seen: true, diff: { dmgMul: 1 },
    body: { x: 0, y: 0, z: 0 },
    reset(x, y, z, yaw, diff) { this.args = { x, y, z, yaw, diff }; this.x = x; this.alive = true; this.hp = 100; },
  };
}

function part(list) {
  const ents = new Map(list.map((r) => [r.id, ent()]));
  const roster = list.map((r) => ({ id: r.id, team: r.team, kind: r.kind, ent: ents.get(r.id) }));
  const g = Object.create(TdmSpawnPart.prototype);
  const died = [];
  Object.assign(g, {
    map: MAPS.pier, time: 4, physics: { los: () => false },
    roster: { list: roster, isMine: (id) => id === 1, get: (id) => roster.find((c) => c.id === id) },
    tdm: { spawns: [], unspawned: false },
    _tdmDied(k, late) { died.push({ k, late }); },
  });
  return { g, roster, died };
}

test('a match start places a puppet and holds a late local player dead', () => {
  const list = [{ id: 1, team: 0, kind: 'local' }, { id: 2, team: 1, kind: 'remote' }];
  const { g, roster, died } = part(list);
  g._tdmStartSpawns(list, 5, true);
  const local = roster[0].ent, puppet = roster[1].ent;
  assert.equal(local.alive, false);
  assert.equal(local.hp, 0);
  assert.equal(g.tdm.unspawned, true);
  assert.deepEqual(died, [{ k: null, late: true }]);
  assert.equal(puppet.alive, true);
  assert.equal(puppet.life, 2);
  assert.ok(puppet.args.x > 0, 'the red puppet stands on end B');
  assert.equal(puppet.args.yaw, MAPS.pier.yawB);
  assert.equal(g.tdm.starts.size, 2);
});

test('a respawn point is on the combatant\'s own end', () => {
  const { g, roster } = part([{ id: 2, team: 1, kind: 'bot' }]);
  const p = g._tdmPickSpawn(roster[0]);
  const set = teamSpawnSet(MAPS.pier, 1);
  assert.ok(set.points.some((q) => q[0] === p[0] && q[1] === p[1] && q[2] === p[2]));
  assert.ok(p[0] > 0);
  const blue = part([{ id: 1, team: 0, kind: 'local' }]);
  const q = blue.g._tdmPickSpawn(blue.roster[0]);
  assert.ok(q[0] < 0);
  assert.ok(teamSpawnSet(MAPS.pier, 0).points.some((s) => s[0] === q[0] && s[2] === q[2]));
});

test('an owned spawn is logged and the log stays capped', () => {
  const { g, roster } = part([{ id: 1, team: 0, kind: 'local' }]);
  const p = teamSpawnSet(MAPS.pier, 0).points[0];
  g._tdmSpawnAt(roster[0], p);
  assert.equal(g.tdm.spawns.length, 1);
  assert.equal(g.tdm.spawns[0].id, 1);
  assert.ok(roster[0].ent.protectedUntil === g.time + TEAM.protect);
  for (let i = 0; i < 250; i++) g._tdmSpawnAt(roster[0], p);
  assert.ok(g.tdm.spawns.length <= 200);
  assert.ok(g.tdm.spawns.every((s) => s.x < 0));
});
