// The small service-weapon models (soldiers' hands, loadout pictures) carry their colours on the vertices: a
// texture on a model simplified across its atlas seams drew streaks (M4A1, QBZ-191; tools/weapon-asset-lod.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SERVICE_IDS, serviceViewDetail } from '../src/config_service.js';

function glbJson(file) {
  const b = fs.readFileSync(new URL(file, import.meta.url));
  assert.equal(b.readUInt32LE(0), 0x46546c67, 'glb magic');
  const len = b.readUInt32LE(12);
  assert.equal(b.readUInt32LE(16), 0x4e4f534a, 'first chunk is JSON');
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
}

test('small models with an atlas have vertex colours and no texture', () => {
  let checked = 0;
  for (const id of SERVICE_IDS) {
    const full = glbJson(`../assets/weapons_real/${id}.glb`);
    if (!(full.materials || []).some((m) => m.name === 'atlas')) continue; // plain-colour models keep their materials
    const lod = glbJson(`../assets/weapons_real/${id}_lod.glb`);
    assert.equal((lod.textures || []).length, 0, id + ' texture');
    assert.equal((lod.images || []).length, 0, id + ' image');
    for (const mesh of lod.meshes) for (const p of mesh.primitives) {
      assert.ok(p.attributes.COLOR_0 !== undefined, id + ' colours');
      assert.equal(p.attributes.TEXCOORD_0, undefined, id + ' texture coordinates');
    }
    const manifest = JSON.parse(fs.readFileSync(new URL(`../assets/weapons_real/${id}.json`, import.meta.url)));
    assert.equal(manifest.lod.colours, 'vertex', id);
    assert.ok(manifest.lod.tris <= 2000, id);
    // the parts a soldier's gun is assembled from are the full model's
    assert.deepEqual(lod.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name).sort(), full.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name).sort(), id);
    checked++;
  }
  assert.ok(checked >= 6);
});

test('the first-person view holds the full model on every tier', () => {
  for (const q of ['low', 'tablet', 'medium', 'high', 'ultra']) {
    assert.equal(serviceViewDetail({ qualityLevel: q, touchMode: q === 'tablet' }), 'full');
  }
});
