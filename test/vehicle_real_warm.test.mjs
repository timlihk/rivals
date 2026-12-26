// The damaged variant of a real vehicle batch (and the tyres' shadow material) is shown for the warm frame and put
// back: its programs are then made behind the loading veil instead of at the first flat tyre or cracked pane.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { CLEAN } from '../src/vehicle_look.js';

registerHooks({ load(url, ctx, next) {
  if (!url.endsWith('.glb')) return next(url, ctx);
  return { shortCircuit: true, format: 'module', source:
    'import fs from "node:fs"; export default fs.readFileSync(new URL(import.meta.url));' };
} });
const { preloadRealVehicle, placeVehicle } = await import('../src/vehicle_real.js');
const { warmRealDamage } = await import('../src/vehicle_real_damage.js');
const rgb = [0.5, 0.035, 0.035], quick = { budgetMs: 1, schedule: async () => {} };
const builder = () => ({ build: () => new THREE.Group(), collider() {} });
const stateful = (group) => { const out = new Set(); for (const v of group.userData.vehicles) for (const { mesh } of v.ids) if (mesh.geometry.attributes.realPart) out.add(mesh); return [...out]; };
const compiled = (mesh) => { const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; mesh.material.onBeforeCompile(s); return s; };

test('warm shows every damage batch in its damaged variant, with the tyre shadow material, and puts it back', async () => {
  const m = await preloadRealVehicle('estate', quick), b = builder();
  const car = placeVehicle(b, {}, m.spec, 2, 3, 0, rgb, CLEAN);
  const meshes = stateful(b.build());
  assert.ok(meshes.length >= 2, 'a glass batch and a trim batch');
  const trim = meshes.filter((x) => x.geometry.attributes.realRestY);
  assert.ok(trim.length >= 1);
  for (const x of meshes) { x.visible = false; x.frustumCulled = true; }
  const before = meshes.map((x) => x.material.customProgramCacheKey()), versions = meshes.map((x) => x.material.version);
  assert.ok(before.every((k) => !k.includes('real-damage')));
  for (const x of meshes) assert.ok(compiled(x).uniforms.realDamage, 'the state texture is a uniform of the undamaged variant too');

  warmRealDamage(true);
  for (const [i, x] of meshes.entries()) {
    assert.ok(x.material.customProgramCacheKey().includes('|real-damage'));
    assert.ok(x.material.version > versions[i], 'three is told to pick the program again');
    assert.ok(x.visible && !x.frustumCulled, 'drawn in the warm frame wherever the camera stands');
    assert.match(compiled(x).vertexShader, /realState/);
  }
  for (const x of trim) assert.equal(x.customDepthMaterial.customProgramCacheKey(), 'real-tyre-depth');
  const depths = trim.map((x) => x.customDepthMaterial);

  warmRealDamage(false);
  assert.deepEqual(meshes.map((x) => x.material.customProgramCacheKey()), before);
  for (const x of meshes) { assert.equal(x.visible, false); assert.equal(x.frustumCulled, true); assert.equal(x.customDepthMaterial, undefined); }

  // the real first damage uses the same shadow material, and a later warm-off does not undo it
  assert.equal(car.setTyreFlat('wheel_FL', 0.7), true);
  trim.forEach((x, i) => assert.equal(x.customDepthMaterial, depths[i]));
  warmRealDamage(true); warmRealDamage(false);
  for (const x of trim) { assert.ok(x.material.customProgramCacheKey().includes('|real-damage')); assert.ok(x.customDepthMaterial); assert.equal(x.visible, false); }
});
