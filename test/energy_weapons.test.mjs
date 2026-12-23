// Energy weapon models (ARC CASTER, FROSTBITE RAY, RICOCHET DISC) build standalone at both detail levels,
// keep the parts contract (spin / disc / mag pivots, owned glow material) and stay within budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setDetail } from '../src/weapon_kit.js';
import { buildTesla, buildFreeze, buildDiscLauncher, accents, glowMat } from '../src/weapon_models_energy.js';
import { insulatorGeo } from '../src/weapon_models_tesla.js';
import { helixGeo } from '../src/weapon_energy_kit.js';

const cache = {};
const M = new Proxy({}, { get: (t, k) => (typeof k === 'string' ? (cache[k] ||= new THREE.MeshStandardMaterial({ name: k })) : undefined) });
const tris = (o) => { let n = 0; o.traverse((c) => { if (c.isMesh) n += c.geometry.attributes.position.count / 3; }); return n; };

function build(fn, detail) {
  const old = setDetail(detail);
  try { return fn(M); } finally { setDetail(old); }
}

for (const [id, fn] of [['tesla', buildTesla], ['freeze', buildFreeze], ['disc', buildDiscLauncher]]) {
  test(`${id}: builds at lite and hd within the triangle budget, glow owns its material`, () => {
    const lite = build(fn, 'lite'), hd = build(fn, 'hd');
    for (const w of [lite, hd]) {
      assert.ok(w.group.isGroup && w.muzzle.z < -0.4 && w.sightY > 0.05);
      assert.ok(w.parts.glow && w.parts.glow.isMesh && !Object.values(M).includes(w.parts.glow.material));
      assert.equal(w.hands.r.length, 12); assert.equal(w.hands.l.length, 12);
    }
    assert.ok(tris(lite.group) < 20000, 'lite triangles ' + tris(lite.group));
    assert.ok(tris(hd.group) < 90000, 'hd triangles ' + tris(hd.group));
  });
}

test('spin parts sit on the bore axis; the disc origin is at its centre', () => {
  for (const fn of [buildTesla, buildFreeze]) {
    const s = build(fn, 'hd').parts.spin;
    assert.equal(s.position.x, 0); assert.equal(s.position.y, 0);
  }
  const w = build(buildDiscLauncher, 'hd');
  const b = new THREE.Box3().setFromObject(w.parts.disc), c = b.getCenter(new THREE.Vector3());
  assert.ok(c.distanceTo(w.parts.disc.position) < 0.004, 'disc bounds centred on its origin');
  assert.ok(Math.abs(b.max.x - b.min.x - 0.19) < 0.004, 'disc scaled to the cradle');
  assert.ok(build(buildFreeze, 'lite').parts.mag.isGroup);
});

test('legacy helpers stay exported for the gadget weapons', () => {
  assert.ok(accents(M).navy && accents(M).hazard);
  assert.ok(glowMat(1, 0, 0).emissive.r === 1);
});

test('insulator stack and helix span exactly their requested length', () => {
  const bb = (g) => { g.computeBoundingBox(); return g.boundingBox; };
  const ins = bb(insulatorGeo(0.17, 0.005, 0.01, 10));
  assert.ok(Math.abs(ins.min.z + 0.17) < 1e-6 && Math.abs(ins.max.z) < 1e-6 && Math.abs(ins.max.x - 0.01) < 1e-4);
  const h = bb(helixGeo(0.025, 0.001, -0.35, -0.48, 20));
  assert.ok(Math.abs(h.min.z + 0.481) < 1e-3 && Math.abs(h.max.z + 0.349) < 1e-3 && Math.abs(h.max.x - 0.026) < 1e-3);
});
