// Item 5b: multi-ray blast exposure behind cover (replaces flat COVER = 0.15 leak on rockets / 40 mm).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { blast } from '../src/blast.js';
import { BLAST } from '../src/config_combat.js';
import { WEAPONS } from '../src/config.js';
import { Physics } from '../src/physics.js';
import { Roster } from '../src/combatants.js';

const box = (minX, maxX, minY, maxY, minZ, maxZ, surface = 'metal') => ({ minX, maxX, minY, maxY, minZ, maxZ, surface });

function simBlast({ dist, boxes, weapon = 'bazooka', legacyCover = false, radius = null, dmg = null }) {
  const def = WEAPONS[weapon];
  const r = radius ?? def.radius;
  const d = dmg ?? def.dmg;
  const hits = [];
  const roster = new Roster();
  roster.reset(1);
  const me = {
    alive: true, shake: 0,
    body: { x: -20, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0.34, h: 1.8, onGround: true },
    chest(out) { return out.set(this.body.x, this.body.y + 1.25, this.body.z); },
  };
  const foe = {
    alive: true, shake: 0,
    body: { x: dist, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0.34, h: 1.8, onGround: true },
    chest(out) { return out.set(this.body.x, this.body.y + 1.2, this.body.z); },
  };
  roster.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: me });
  roster.add({ id: 100, team: 1, kind: 'bot', owner: 1, ent: foe });
  const game = {
    state: 'live', roster, player: me,
    get myId() { return roster.localId; },
    fx: { explosion() {}, water: null, blastFloor: () => null, sourceWind: () => 1, flash() {}, spawn() {}, addDebris() {}, scorchFloor() {}, decal() {}, sparks() {}, S: { glow: 0, smoke: 1 }, D: { scorch: 0 } },
    audio: { explosion() {}, special() {} },
    physics: new Physics(boxes),
    distTo: (x, z) => Math.hypot(x - me.body.x, z - me.body.z),
    panTo: () => 0,
    hit(v, amount, zone, point, w, s, opts) { hits.push({ v, dmg: amount, opts }); },
  };
  const prev = BLAST.legacyCover;
  BLAST.legacyCover = legacyCover;
  try {
    // origin at y=0.95 -> lifted oy = 1.20, level with foe chest for exact horizontal distance
    blast(game, new THREE.Vector3(0, 0.95, 0), { radius: r, dmg: d, owner: 1, weapon, selfMul: 0.5, big: weapon === 'bazooka' });
  } finally {
    BLAST.legacyCover = prev;
  }
  const h = hits.find((x) => x.v === 100);
  return h ? h.dmg : 0;
}

test('5b: BLAST config exposes legacyCover toggle and coverLeak value', () => {
  assert.equal(typeof BLAST.legacyCover, 'boolean');
  assert.equal(BLAST.legacyCover, false);
  assert.equal(BLAST.coverLeak, 0.15);
});

test('5b: open-air rocket and 40 mm damage is identical to legacy linear falloff at 2, 4 and 6 m', () => {
  for (const weapon of ['bazooka', 'gl']) {
    const { dmg, radius } = WEAPONS[weapon];
    for (const dist of [2, 4, 6]) {
      const expected = dist < radius ? dmg * (1 - dist / radius) : 0;
      const got = simBlast({ dist, boxes: [], weapon, legacyCover: false });
      const leg = simBlast({ dist, boxes: [], weapon, legacyCover: true });
      assert.ok(Math.abs(got - expected) < 1e-6, `${weapon} @ ${dist}m: got ${got} != expected ${expected}`);
      assert.ok(Math.abs(got - leg) < 1e-6, `${weapon} @ ${dist}m: new ${got} != legacy ${leg}`);
    }
  }
});

test('5b: solid 2.44 m steel wall blocks rocket and 40 mm blasts completely by default, while legacyCover restores 15% leak', () => {
  // 2.44 m wide solid steel container between origin (x=0) and target (x=4)
  const steelWall = [box(0.8, 3.24, 0, 2.59, -6, 6, 'metal')];
  for (const weapon of ['bazooka', 'gl']) {
    const newDmg = simBlast({ dist: 4, boxes: steelWall, weapon, legacyCover: false });
    const legDmg = simBlast({ dist: 4, boxes: steelWall, weapon, legacyCover: true });
    assert.equal(newDmg, 0, `${weapon} must deal 0 through solid 2.44 m wall`);
    const expectedLeg = WEAPONS[weapon].dmg * (1 - 4 / WEAPONS[weapon].radius) * 0.15;
    assert.ok(Math.abs(legDmg - expectedLeg) < 1e-6, `${weapon} legacy leak: ${legDmg} != ${expectedLeg}`);
  }
});

test('5b: partial (waist-high) cover reduces rocket and 40 mm blast damage between 0 and open-air', () => {
  const halfCover = [box(1.5, 1.9, 0, 1.05, -4, 4, 'concrete')];
  for (const weapon of ['bazooka', 'gl']) {
    const openDmg = simBlast({ dist: 3, boxes: [], weapon, legacyCover: false });
    const partialDmg = simBlast({ dist: 3, boxes: halfCover, weapon, legacyCover: false });
    assert.ok(partialDmg > 0 && partialDmg < openDmg, `${weapon} behind half cover: ${partialDmg} vs open ${openDmg}`);
  }
});
