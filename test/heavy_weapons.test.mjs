import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ringXY, spaced, crimpProfile } from '../src/weapon_hardware.js';
import { setDetail } from '../src/weapon_kit.js';
import { buildBazooka, buildRailgun, buildPlasma } from '../src/weapon_models_heavy.js';
import { buildMinigun, buildFlamer } from '../src/weapon_models_minigun.js';

test('ringXY spreads n points on the circle, phase in turns', () => {
  const p = ringXY(6, 0.03);
  assert.equal(p.length, 6);
  for (const [x, y] of p) assert.ok(Math.abs(Math.hypot(x, y) - 0.03) < 1e-12);
  assert.ok(Math.abs(p[0][0] - 0.03) < 1e-12 && Math.abs(p[0][1]) < 1e-12);
  const q = ringXY(4, 1, 0.25);
  assert.ok(Math.abs(q[0][0]) < 1e-12 && Math.abs(q[0][1] - 1) < 1e-12, 'quarter turn starts at +y');
});

test('spaced includes both ends and handles n = 1', () => {
  assert.deepEqual(spaced(3, 0, 1), [0, 0.5, 1]);
  assert.deepEqual(spaced(1, 2, 5), [2]);
  const s = spaced(5, -0.4, -0.2);
  assert.equal(s.length, 5);
  assert.ok(Math.abs(s[4] + 0.2) < 1e-12);
});

test('crimpProfile runs 0..len with z non-decreasing and stays outside the hose', () => {
  const r = 0.004, len = 0.028, p = crimpProfile(r, len, 3);
  assert.equal(p[0][1], 0);
  assert.ok(Math.abs(p[p.length - 1][1] - len) < 1e-12);
  for (let i = 1; i < p.length; i++) assert.ok(p[i][1] >= p[i - 1][1] - 1e-12, 'z must not go backwards');
  for (const [rr, z] of p) if (z > 0 && z < len) assert.ok(rr >= r, 'sleeve radius at least the hose radius');
});

// Builder contract at both detail levels (gun space, part pivots, budgets).
const M = new Proxy({}, { get: (t, k) => (t[k] ||= new THREE.MeshStandardMaterial({ name: String(k) })) });
const BUILDERS = { bazooka: buildBazooka, railgun: buildRailgun, plasma: buildPlasma, minigun: buildMinigun, flamer: buildFlamer };
const PARTS = { bazooka: ['rocket'], railgun: ['mag', 'ocular'], plasma: ['mag'], minigun: ['spin', 'mag'], flamer: ['mag', 'pilot'] };

function census(group) {
  let tris = 0, calls = 0;
  group.traverse((o) => { if (o.isMesh) { calls++; tris += o.geometry.attributes.position.count / 3; } });
  return { tris, calls };
}

for (const detail of ['lite', 'hd']) {
  test(`heavy weapons keep the builder contract at ${detail}`, () => {
    const old = setDetail(detail);
    try {
      for (const [id, build] of Object.entries(BUILDERS)) {
        const w = build(M);
        assert.ok(w.group.isGroup && w.muzzle.isVector3 && Number.isFinite(w.sightY), id);
        assert.ok(w.muzzle.z < -0.4, `${id}: muzzle out along -z`);
        for (const k of PARTS[id]) assert.ok(w.parts[k], `${id}: parts.${k}`);
        assert.equal(w.hands.r.length, 12);
        assert.equal(w.hands.l.length, 12);
        const { tris, calls } = census(w.group);
        assert.ok(tris <= 90000, `${id}: ${tris} triangles`);
        assert.ok(calls <= 16, `${id}: ${calls} draw calls`);
        if (detail === 'lite') assert.ok(tris <= 20000, `${id}: lite ${tris} triangles`);
      }
    } finally { setDetail(old); }
  });
}

test('minigun barrels spin about z on the cluster axis; flamer pilot is its own mesh', () => {
  const mg = buildMinigun(M);
  const spin = mg.parts.spin;
  assert.equal(spin.position.x, 0);
  assert.equal(spin.position.y, 0);
  const box = new THREE.Box3().setFromObject(spin);
  assert.ok(Math.abs(box.min.x + box.max.x) < 0.002 && Math.abs(box.min.y + box.max.y) < 0.002, 'cluster centred on the axis');
  const fl = buildFlamer(M);
  assert.ok(fl.parts.pilot.isMesh && fl.parts.pilot.parent === fl.group);
  const bz = buildBazooka(M);
  assert.ok(bz.parts.rocket.isGroup && bz.parts.rocket.parent === bz.group, 'rocket toggled as one group');
});
