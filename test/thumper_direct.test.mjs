// THUMPER 40 direct hit. A play test once saw ten
// rounds do no damage to a standing target at 12 m. The cause was the test's placement, not the weapon: its target
// stood on (Pier) or behind (Town) the map's edge fence, a box that lets bullets and sight lines through
// (bulletPass) and that a grenade bounces off. These tests hold both halves with the real Grenades step:
// a round that reaches a body in its first flight goes off there, about 0.4 s after a 12 m shot, as the weapon
// card says ("Pops on a direct hit"); a bullet-pass fence in front of the body sends the same round away.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { Grenades } = await import('../src/grenades.js');
const { ContactWorld, resetContact } = await import('../src/loose_contact.js');
const { WEAPONS } = await import('../src/config.js');
const { CONTACT } = await import('../src/config_contacts.js');

const GL = WEAPONS.gl, ME = 1;
const box = (minX, minY, minZ, maxX, maxY, maxZ, extra = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface: 'concrete', ...extra });
const FLOOR = box(-50, -1, -50, 50, 0, 50);
// a soldier's hit volume as one box 0.4 m wide, feet at y 0 (the real ones are bone boxes: src/bot_hitbox.js)
const BODY = { minX: -0.2, minY: 0, minZ: -12.15, maxX: 0.2, maxY: 1.75, maxZ: -11.85 };

// segment against the body box: the roster's rayHit as the grenade calls it (src/combatants.js)
function rayHit(owner, ox, oy, oz, dx, dy, dz, maxT) {
  let t0 = 0, t1 = maxT;
  for (const [o, d, lo, hi] of [[ox, dx, BODY.minX, BODY.maxX], [oy, dy, BODY.minY, BODY.maxY], [oz, dz, BODY.minZ, BODY.maxZ]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
    const a = (lo - o) / d, b = (hi - o) / d;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    if (t0 > t1) return null;
  }
  return { t: t0, zone: 'body', point: new THREE.Vector3(ox + dx * t0, oy + dy * t0, oz + dz * t0) };
}

function world(solids, { mine = true } = {}) {
  const game = {
    fx: { contacts: new ContactWorld(solids), impact() {}, spawn() {}, S: {} },
    roster: { isMine: () => mine, rayHit },
    audio: { bounce() {} }, distTo: () => 10, panTo: () => 0, noise() {},
  };
  return new Grenades(game);
}

// a round as Grenades.spawn makes it, without the model (no renderer in a test)
function round(from, aim) {
  const pos = new THREE.Vector3(...from), vel = new THREE.Vector3(...aim).sub(pos).normalize().multiplyScalar(GL.speed);
  const n = { id: 1, pos, vel, owner: ME, def: GL, fuse: GL.fuse, trail: 0, flown: 0, bounced: false, spin: new THREE.Vector3(),
    mesh: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), rotation: new THREE.Euler() } };
  resetContact(n);
  n.rule = { gravity: GL.gravity, bounce: GL.restitution, slide: GL.friction, sleep: CONTACT.grenadeSleep, roll: CONTACT.rollLoss };
  return n;
}

// flies the round until it must go off: { t (s), pos, bounced }
function fly(nades, n) {
  for (let f = 1; f <= 600; f++) if (nades._tick(n, 1 / 60)) return { t: f / 60, pos: n.pos.clone(), bounced: n.bounced };
  return { t: Infinity, pos: n.pos.clone(), bounced: n.bounced };
}

const EYE = [0, 1.5, 0];

test('a round that reaches the body in its first flight goes off on it, about 0.4 s after a 12 m shot', () => {
  const r = fly(world([FLOOR]), round(EYE, [0, 1.25, -12]));
  assert.ok(r.t > 0.3 && r.t < 0.45, `went off after ${r.t.toFixed(2)} s`);
  assert.equal(r.bounced, false);
  assert.ok(Math.abs(r.pos.z - BODY.maxZ) < 0.02 && Math.abs(r.pos.x) <= 0.2 && r.pos.y > 0 && r.pos.y < 1.75, `at the body's front: ${r.pos.toArray().map((v) => v.toFixed(2))}`);
});

test('every height of the body counts, from the shins to the head', () => {
  for (const y of [0.9, 1.25, 1.6, 2.0, 2.4]) { // the aim point: the round drops about 0.8 m on the way
    const r = fly(world([FLOOR]), round(EYE, [0, y, -12]));
    assert.ok(r.t < 0.45 && !r.bounced, `aim ${y}: ${r.t.toFixed(2)} s`);
  }
});

test('a round that passes beside the body flies on and goes off on its fuse', () => {
  const r = fly(world([FLOOR]), round(EYE, [0.6, 1.25, -12]));
  assert.ok(Math.abs(r.t - GL.fuse) < 0.05, `fuse ${r.t.toFixed(2)} s`);
  assert.ok(r.pos.z < -20, 'well behind the target: ' + r.pos.z.toFixed(1));
});

test('a bullet-pass edge fence in front of the body sends the round away', () => {
  // the Pier's north fence as that target met it: its face 0.18 m in front of the body's axis
  const fence = box(-30, 0, -12.4, 30, 5, -11.82, { surface: 'wood', bulletPass: true });
  const r = fly(world([FLOOR, fence]), round(EYE, [0, 1.25, -12]));
  assert.equal(r.bounced, true, 'it met the fence first');
  assert.ok(Math.abs(r.t - GL.fuse) < 0.05, `no pop: it went off on its fuse (${r.t.toFixed(2)} s)`);
  assert.ok(r.pos.z > BODY.maxZ + 3, `metres back towards the shooter: z ${r.pos.z.toFixed(1)}`);
});

test('first flight only: a round that has already bounced does not go off on a body (it is a bouncing grenade then)', () => {
  const r = fly(world([FLOOR]), round(EYE, [0, 0, -6])); // into the ground half way
  assert.equal(r.bounced, true);
  assert.ok(Math.abs(r.t - GL.fuse) < 0.05, `fuse ${r.t.toFixed(2)} s`);
});

test('only the owner\'s page decides a direct hit: another page\'s copy flies on until its burst message', () => {
  const r = fly(world([FLOOR], { mine: false }), round(EYE, [0, 1.25, -12]));
  assert.ok(r.t > 1, `the copy did not go off on the body (${r.t.toFixed(2)} s)`);
});
