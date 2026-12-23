// Central's high-tier-only structural detail (src/hk_bridge.js soffit, src/hk_princes.js stair metalwork and
// arcade beams): the meshes exist, carry the hkHigh tag the frame switch reads, have whole finite normals and
// stay inside the triangle budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { buildHKCentral } from '../src/map_hk_central.js';

function stubCanvas() {
  return { width: 0, height: 0, getContext: () => ({
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
    fillRect() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, beginPath() {}, rect() {}, clip() {},
    measureText: (s) => ({ width: s.length * 10 }), fillText() {},
  }) };
}
function stubMaterials() {
  const mk = () => { const m = new THREE.MeshStandardMaterial(); m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => 'stub'; m.userData.giHooked = true; return m; };
  return new Proxy({}, { get(t, k) { if (k === 'paint') return () => mk(); if (!t[k]) t[k] = mk(); return t[k]; } });
}
function triangleCount(g) {
  if (!g) return 0;
  const n = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0;
  return Math.floor(n / 3);
}

test('hkcentral: high-tier detail meshes are tagged hkHigh, finite and under budget', () => {
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: stubCanvas };
  try {
    const wb = new WorldBuilder();
    buildHKCentral(wb, stubMaterials());
    const g = wb.build();
    let tris = 0, meshes = 0;
    g.traverse((o) => {
      if (!o.isMesh || !o.material.userData.hkHigh) return;
      meshes++;
      const p = o.geometry.attributes.position, n = o.geometry.attributes.normal;
      assert.ok(p && n && p.count === n.count && p.count > 0, 'positions and normals');
      for (let i = 0; i < p.count; i++) {
        assert.ok(Number.isFinite(p.getX(i)) && Number.isFinite(p.getY(i)) && Number.isFinite(p.getZ(i)), 'finite vertex');
        const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
        assert.ok(l > 0.5 && l < 1.5, 'whole normal');
      }
      tris += triangleCount(o.geometry);
    });
    assert.ok(meshes >= 5, `high-only meshes: ${meshes}`);
    assert.ok(tris > 500 && tris < 6000, `high-only triangles: ${tris}`);
  } finally { globalThis.document = prevDoc; }
});
