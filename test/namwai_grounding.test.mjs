// Verifies that Nam Wai's rendered-terrain height query (L.surfaceY / playSurfaceY) matches the
// actual ground and backdrop triangles and that every tree trunk in the village, edges and backdrop
// sits cleanly on the ground rather than floating or sinking on slopes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WorldBuilder } from '../src/geo.js';
import { villageLayout } from '../src/namwai_layout.js';
import { buildGroundMesh } from '../src/namwai_ground.js';
import { buildBackdrop, playSurfaceY } from '../src/namwai_backdrop.js';
import { buildEdges } from '../src/namwai_edges.js';
import { buildProps } from '../src/namwai_props.js';

function stubMaterials() {
  const mk = () => new THREE.MeshStandardMaterial();
  return new Proxy({}, {
    get(t, k) {
      if (k === 'paint') return () => mk();
      if (!t[k]) t[k] = mk();
      return t[k];
    },
  });
}

test('namwai: surfaceY matches rendered ground and backdrop triangles and grounds all trunks', () => {
  const M = stubMaterials();
  const L = villageLayout();
  const wbGround = new WorldBuilder();
  buildGroundMesh(wbGround, M, L);
  const gGroup = wbGround.build();
  const wbBd = new WorldBuilder();
  buildBackdrop(wbBd, M, L);
  const bdGroup = wbBd.build();
  const wbEd = new WorldBuilder();
  buildEdges(wbEd, M, L);
  const edGroup = wbEd.build();
  const wbPr = new WorldBuilder();
  buildProps(wbPr, M, L);
  wbPr.build();

  assert.equal(typeof L.surfaceY, 'function', 'buildBackdrop exposes L.surfaceY');
  const groundMeshes = [];
  gGroup.traverse((o) => { if (o.isMesh) groundMeshes.push(o); });
  const bdTerrain = bdGroup.children.filter((m) => m.material.vertexColors);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const surfY = (x, z) => {
    ray.set(new THREE.Vector3(x, 300, z), down);
    const h1 = ray.intersectObjects(groundMeshes, false);
    if (h1.length) return h1[0].point.y;
    const h2 = ray.intersectObjects(bdTerrain, false);
    return h2.length ? h2[0].point.y : null;
  };

  // Spot-check steep hillside corners and north embankment against exact raycasts
  for (const [x, z] of [[107.2, 71.7], [-108.2, 69.3], [102.6, 59], [75.15, -17.69], [-40, 25]]) {
    const sy = surfY(x, z);
    assert.ok(sy !== null, `terrain hit at ${x},${z}`);
    assert.ok(Math.abs(L.surfaceY(x, z) - sy) < 0.04, `surfaceY matches mesh at ${x},${z}`);
  }
  assert.ok(Math.abs(playSurfaceY(L.ground, -21, 46) - surfY(-21, 46)) < 1e-4);

  // Every trunk the backdrop and the edges plant (src/namwai_flora.js keeps their bases) starts in the ground
  assert.ok(L.flora.rooted.length > 40, 'backdrop and edge trees are planted');
  for (const t of L.flora.rooted) {
    const sy = surfY(t.x, t.z);
    if (sy === null) continue;
    assert.ok(t.y <= sy - 0.1, `trunk at (${t.x.toFixed(1)},${t.z.toFixed(1)}) floats: base ${t.y.toFixed(2)} > ${sy.toFixed(2)}`);
  }
});
