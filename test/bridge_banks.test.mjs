// Iron Bridge far woods (src/bridge_banks.js): the crowns written straight into one geometry are the crowns
// that three.js would have built one by one (clone, shape, computeVertexNormals, merge).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BANK_WOODS, woodSites, bankWoods } from '../src/bridge_banks.js';

const hash = (x, z, k) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
function reference(heightAt, clump) {
  const W = BANK_WOODS, crowns = [], unit = [0, 1].map((d) => mergeVertices(new THREE.IcosahedronGeometry(1, d)));
  for (const side of [-1, 1]) woodSites(side, clump).forEach(([x, z, r, h], n) => {
    let y = Infinity;
    for (const dx of [-W.mesh, 0, W.mesh]) for (const dz of [-W.mesh, 0, W.mesh]) y = Math.min(y, heightAt(Math.abs(x + dx), z + dz));
    const near = Math.abs(x) <= W.coarse, g = unit[near ? 1 : 0].clone(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 - W.lump / 2 + W.lump * hash(Math.round(p.getX(i) * 50) + n, Math.round(p.getZ(i) * 50), Math.round(p.getY(i) * 50));
      p.setXYZ(i, p.getX(i) * k * r, p.getY(i) * k * h * 0.5, p.getZ(i) * k * r);
    }
    g.translate(x, y + h * (near ? W.lift : W.foot), z);
    g.computeVertexNormals();
    crowns.push(g);
  });
  return mergeGeometries(crowns);
}

test('the woods in one pass equal the woods built tree by tree', () => {
  const heightAt = (ax, z) => 3 * Math.sin(ax * 0.03) + 2 * Math.cos(z * 0.021), clump = (x, z) => 0.6 + 0.4 * Math.sin(x * 0.05) * Math.cos(z * 0.05);
  const added = [];
  const n = bankWoods({ add: (m, g) => added.push(g) }, { sand: new THREE.MeshStandardMaterial() }, new THREE.MeshStandardMaterial(), heightAt, clump);
  const got = added[0], want = reference(heightAt, clump);
  assert.ok(n > 400);
  assert.equal(got.attributes.position.count, want.attributes.position.count);
  assert.deepEqual(Array.from(got.index.array), Array.from(want.index.array));
  let dp = 0, dn = 0, du = 0;
  const gp = got.attributes.position.array, wp = want.attributes.position.array, gn = got.attributes.normal.array, wn = want.attributes.normal.array;
  for (let i = 0; i < gp.length; i++) { dp = Math.max(dp, Math.abs(gp[i] - wp[i])); dn = Math.max(dn, Math.abs(gn[i] - wn[i])); }
  const gu = got.attributes.uv.array, wu = want.attributes.uv.array;
  for (let i = 0; i < gu.length; i++) du = Math.max(du, Math.abs(gu[i] - wu[i]));
  assert.ok(dp < 1e-3, 'positions differ by ' + dp);
  assert.ok(dn < 1e-3, 'normals differ by ' + dn);
  assert.equal(du, 0);
});
