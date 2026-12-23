// Real-map spawn facing checks (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { PLAYER } from '../../../src/config.js';
import { SPAWN_FACE, SPAWN_FACE_ALLOW } from '../../../src/config_spawn.js';
import { facingFree, spawnCentre, spawnYaw, yawTowards } from '../../../src/spawn_facing.js';
import { teamSpawnSet } from '../../../src/maps.js';
import { forwardPick, teamCentre } from '../../../src/spawn_forward.js';

const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = Math.abs(a - b) % TAU; return d > Math.PI ? TAU - d : d; };

function spawnSets(map) {
  const out = [
    ['duelA', map.spawnsA, spawnCentre(map.spawnsB), map.yawA],
    ['duelB', map.spawnsB, spawnCentre(map.spawnsA), map.yawB],
  ];
  const z = map.duelZone;
  if (z && z.spawnsA && z.spawnsB) {
    out.push(['zoneA', z.spawnsA, spawnCentre(z.spawnsB), map.yawA]);
    out.push(['zoneB', z.spawnsB, spawnCentre(z.spawnsA), map.yawB]);
  }
  const a = teamSpawnSet(map, 0), b = teamSpawnSet(map, 1);
  const fa = new Set(a.flex), fb = new Set(b.flex);
  const mainA = a.points.filter((_, i) => !fa.has(i)), mainB = b.points.filter((_, i) => !fb.has(i));
  out.push(['teamA', mainA, spawnCentre(mainB), map.yawA]);
  out.push(['teamB', mainB, spawnCentre(mainA), map.yawB]);
  const flexA = a.points.filter((_, i) => fa.has(i)), flexB = b.points.filter((_, i) => fb.has(i));
  if (flexA.length) out.push(['flexA', flexA, spawnCentre(mainB), map.yawA]);
  if (flexB.length) out.push(['flexB', flexB, spawnCentre(mainA), map.yawB]);
  return out;
}

function forwardPoints(map, physics, nav) {
  const a = teamSpawnSet(map, 0), b = teamSpawnSet(map, 1);
  const ca = teamCentre(map, 0, teamSpawnSet), cb = teamCentre(map, 1, teamSpawnSet);
  if (!ca || !cb) return { front: null, points: [] };
  const front = { x: (ca.x + cb.x) / 2, z: (ca.z + cb.z) / 2, y: 0 };
  const mates = a.points.slice(0, 4).map((p) => ({ x: p[0], y: p[1], z: p[2] }));
  const enemies = b.points.slice(0, 4).map((p) => ({ x: p[0], y: p[1], z: p[2] }));
  const los = (p, e) => physics.los(e.x, e.y + PLAYER.eye, e.z, p[0], p[1] + PLAYER.eye, p[2]);
  const points = [];
  for (let id = 0; id < 3; id++) {
    for (let life = 1; life < 3; life++) {
      const p = forwardPick({
        front, home: ca, enemies, mates, los, id, life,
        nodeAt: (x, y, z, r) => nav.nodeAt(x, y, z, r),
        reach: (q) => !nav.findPath || !!nav.findPath(q[0], q[1], q[2], front.x, front.y, front.z),
      });
      if (p) points.push(p);
    }
  }
  return { front, points };
}

export function registerSpawnFacingMaps(test, { MAPS, MAP_ORDER, get }) {
  for (const key of MAP_ORDER) {
    test(`${key}: every spawn opens on at least ${SPAWN_FACE.minFree} m of open space`, () => {
      const { map, physics, nav } = get(key);
      const checked = [];
      const verify = (set, i, p, aim, fixed) => {
        const name = `${key}:${set}:${i}`, allow = SPAWN_FACE_ALLOW[name];
        const yaw = spawnYaw(physics, map, p, aim, fixed);
        const free = facingFree(physics, p, yaw, map.bounds);
        checked.push(name);
        assert.ok(angDiff(yaw, yawTowards(p, aim)) <= SPAWN_FACE.maxTurn + 1e-9, `${name}: facing stays at the enemy side`);
        assert.ok(free >= SPAWN_FACE.minFree || allow, `${name} at ${p[0]},${p[2]} sees ${free.toFixed(1)} m`);
      };
      for (const [set, pts, aim, fixed] of spawnSets(map)) pts.forEach((p, i) => verify(set, i, p, aim, fixed));
      const fwd = forwardPoints(map, physics, nav);
      fwd.points.forEach((p, i) => {
        const name = `${key}:fwd:${i + 1}`, allow = SPAWN_FACE_ALLOW[name];
        const yaw = spawnYaw(physics, map, p, fwd.front, p[3]);
        const free = facingFree(physics, p, yaw, map.bounds);
        checked.push(name);
        assert.ok(free >= SPAWN_FACE.minFree || allow, `${name} at ${p[0]},${p[2]} sees ${free.toFixed(1)} m`);
      });
      assert.ok(checked.length > 0);
    });
  }

  test('spawn lists stay positions only: the yaw rule never rewrites a map table', () => {
    for (const key of MAP_ORDER) {
      const m = MAPS[key];
      for (const list of [m.spawnsA, m.spawnsB, ...(m.duelZone ? [m.duelZone.spawnsA, m.duelZone.spawnsB] : []), m.teamSpawns.A, m.teamSpawns.B]) {
        for (const p of list) assert.equal(p.length, 3, `${key}: spawn ${p} has no extra fields`);
      }
      assert.ok(Number.isFinite(m.yawA) && Number.isFinite(m.yawB));
    }
  });

  test('mode_duel places the measured yaw for the player and the bot', async () => {
    const { DuelPart } = await import('../../../src/mode_duel.js');
    const { map, physics } = get('town');
    const seen = [];
    const noop = () => {};
    const g = Object.create(DuelPart.prototype);
    Object.assign(g, {
      map, physics, settings: { difficulty: 'normal' }, round: 0, score: [0, 0], roundTime: 0,
      player: { reset: (x, y, z, yaw) => seen.push(['player', yaw]) },
      bot: { reset: (x, y, z, yaw) => seen.push(['bot', yaw]) },
      netSync: { reset: noop }, arsenal: { reset: noop }, input: { resetToggles: noop },
      fx: { reset: noop }, ballistics: { reset: noop }, destruct: { reset: noop }, trails: { reset: noop },
      seek: { reset: noop }, hud: { hideBanner: noop, banner: noop }, audio: { say: noop },
      _clearGrenades: noop, _clearProjectiles: noop,
    });
    g._beginRound(false, 0, 0);
    const ps = map.spawnsA[0], bs = map.spawnsB[0];
    assert.equal(seen[0][1], spawnYaw(physics, map, ps, spawnCentre(map.spawnsB), map.yawA));
    assert.equal(seen[1][1], spawnYaw(physics, map, bs, spawnCentre(map.spawnsA), map.yawB));
    for (const [who, yaw] of seen) {
      const p = who === 'player' ? ps : bs;
      assert.ok(facingFree(physics, p, yaw, map.bounds) >= SPAWN_FACE.minFree,
        `${who} opens on ${facingFree(physics, p, yaw, map.bounds).toFixed(1)} m`);
    }
  });

  test('mode_tdm_spawn places the measured yaw on a base point', async () => {
    const { TdmSpawnPart } = await import('../../../src/mode_tdm_spawn.js');
    const { map, physics } = get('town');
    const got = [];
    const ent = {
      alive: true, life: 1, hp: 100, remote: false, seen: true, diff: null, body: { x: 0, y: 0, z: 0 },
      reset(x, y, z, yaw) { got.push(yaw); this.alive = true; },
    };
    const c = { id: 1, team: 0, kind: 'local', ent };
    const t = Object.create(TdmSpawnPart.prototype);
    Object.assign(t, { map, physics, time: 0, tdm: { spawns: [] }, roster: { isMine: () => true, list: [c] } });
    const p = teamSpawnSet(map, 0).points[0];
    t._tdmSpawnAt(c, p);
    assert.equal(got[0], spawnYaw(physics, map, p, teamCentre(map, 1, teamSpawnSet), map.yawA));
    assert.ok(facingFree(physics, p, got[0], map.bounds) >= SPAWN_FACE.minFree);
    const puppet = { id: 2, team: 1, kind: 'remote', ent: { ...ent, life: 3, reset: (x, y, z, yaw) => got.push(yaw) } };
    t.roster.list.push(puppet);
    const q = teamSpawnSet(map, 1).points[0];
    t._tdmPlacePuppet(puppet, q);
    assert.equal(got[1], spawnYaw(physics, map, q, teamCentre(map, 0, teamSpawnSet), map.yawB));
  });
}
