// Verifies that Central's static geometry + collider cache produces identical colliders and intact
// geometry across cold and warm builds, even after disposing the previous world's meshes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { buildHKCentral } from '../src/map_hk_central.js';
import { hkTint } from '../src/hk_geo.js';

function stubCanvas() {
  return {
    width: 0, height: 0,
    getContext: () => ({
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
      fillRect() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, beginPath() {}, rect() {}, clip() {},
      measureText: (s) => ({ width: s.length * 10 }), fillText() {},
    }),
  };
}

function stubMaterials() {
  const mk = () => {
    const m = new THREE.MeshStandardMaterial();
    m.onBeforeCompile = () => {};
    m.customProgramCacheKey = () => 'stub';
    m.userData.giHooked = true;
    return m;
  };
  return new Proxy({}, {
    get(t, k) {
      if (k === 'paint') return () => mk();
      if (!t[k]) t[k] = mk();
      return t[k];
    },
  });
}

test('hkcentral: cached warm rebuild matches cold colliders and survives mesh disposal', () => {
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: stubCanvas };
  try {
    const M = stubMaterials();
    assert.equal(hkTint(M.wall, 0.9, 0.9, 0.9).userData.giHooked, true, 'hkTint preserves giHooked');

    const wb1 = new WorldBuilder();
    buildHKCentral(wb1, M);
    const g1 = wb1.build();
    const cols1 = wb1.colliders.map((c) => [c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ, c.surface, c.bulletPass]);
    const verts1 = g1.children.reduce((s, m) => s + m.geometry.attributes.position.count, 0);

    // Simulate switching away from Central: dispose every mesh geometry in the first build
    g1.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });

    const wb2 = new WorldBuilder();
    buildHKCentral(wb2, M);
    const g2 = wb2.build();
    const cols2 = wb2.colliders.map((c) => [c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ, c.surface, c.bulletPass]);
    const verts2 = g2.children.reduce((s, m) => s + m.geometry.attributes.position.count, 0);

    assert.equal(cols2.length, cols1.length, 'identical collider count');
    assert.deepEqual(cols2, cols1, 'identical collider boxes and order');
    assert.equal(verts2, verts1, 'identical vertex count after dispose + warm rebuild');
    assert.ok(verts2 > 50000, 'non-empty Central geometry');
  } finally {
    globalThis.document = prevDoc;
  }
});
