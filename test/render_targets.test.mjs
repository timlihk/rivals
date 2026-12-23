// Render targets of the post chain (src/render_passes.js): full-screen-only targets carry no depth buffer,
// and an idle pass can hand its targets back.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ScaledBloomPass, ScaledGTAOPass, bloomTargets, gtaoTargets, releaseTargets, generateSeededPdNoise } from '../src/render_passes.js';

test('bloom and AO targets that only receive full-screen passes have no depth buffer', () => {
  const bloom = new ScaledBloomPass(new THREE.Vector2(64, 32), 0.2, 0.5, 1);
  for (const rt of bloomTargets(bloom)) assert.equal(rt.depthBuffer, false);
  const ao = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 64, 32, 0.5);
  assert.equal(ao.gtaoRenderTarget.depthBuffer, false);
  assert.equal(ao.pdRenderTarget.depthBuffer, false);
  assert.ok(ao.normalRenderTarget.depthTexture, 'the normal pass keeps its depth texture (AO reads it)');
  assert.equal(gtaoTargets(ao).length, 3);
});

test('releaseTargets disposes every target once and keeps the objects', () => {
  const rts = [new THREE.WebGLRenderTarget(4, 4), new THREE.WebGLRenderTarget(2, 2)];
  let n = 0;
  for (const rt of rts) rt.addEventListener('dispose', () => n++);
  releaseTargets(rts);
  assert.equal(n, 2);
  assert.equal(rts[0].width, 4);
});

test('ScaledGTAOPass suppresses shadow map updates during the normals pass even with visible noAO shadow casters', () => {
  const scene = new THREE.Scene();
  const caster = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  caster.castShadow = true;
  caster.userData.noAO = true;
  scene.add(caster);
  const ao = new ScaledGTAOPass(scene, new THREE.PerspectiveCamera(), 64, 32, 0.5);
  const shadowMap = { autoUpdate: true, needsUpdate: true };
  let observed = null;
  let normalCellsCalled = 0;
  ao.showNormalCells = () => { normalCellsCalled++; };
  ao.renderOverride = () => {
    observed = {
      autoUpdate: shadowMap.autoUpdate,
      needsUpdate: shadowMap.needsUpdate,
      casterVisible: caster.visible,
    };
  };
  ao.renderPass = () => {};
  ao.render({ shadowMap }, null, null);
  assert.deepEqual(observed, { autoUpdate: false, needsUpdate: false, casterVisible: false });
  assert.equal(normalCellsCalled, 1);
  assert.equal(shadowMap.autoUpdate, true);
  assert.equal(shadowMap.needsUpdate, true);
  assert.equal(caster.visible, true);
});

test('ScaledGTAOPass restores shadowMap flags and visibility when renderOverride throws', () => {
  const scene = new THREE.Scene();
  const caster = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  caster.castShadow = true;
  caster.userData.noAO = true;
  scene.add(caster);
  const ao = new ScaledGTAOPass(scene, new THREE.PerspectiveCamera(), 64, 32, 0.5);
  const shadowMap = { autoUpdate: true, needsUpdate: false };
  ao.renderOverride = () => { throw new Error('boom'); };
  ao.renderPass = () => {};
  assert.throws(() => ao.render({ shadowMap }, null, null), /boom/);
  assert.equal(shadowMap.autoUpdate, true);
  assert.equal(shadowMap.needsUpdate, false);
  assert.equal(caster.visible, true);
});

test('ScaledGTAOPass pdNoiseTexture is deterministic regardless of Math.random or prior object creation', () => {
  const ao1 = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 64, 32, 0.5);
  const bytes1 = new Uint8Array(ao1.pdNoiseTexture.image.data);
  assert.equal(bytes1.length, 64 * 64 * 4);

  // Consume Math.random and allocate Three.js objects/textures before building a second pass.
  for (let i = 0; i < 200; i++) Math.random();
  new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const ao2 = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 64, 32, 0.5);
  assert.deepEqual(ao2.pdNoiseTexture.image.data, bytes1);

  // Even extreme Math.random overrides must not change the generated noise bytes.
  const origRandom = Math.random;
  try {
    Math.random = () => 0;
    const aoZero = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 64, 32, 0.5);
    assert.deepEqual(aoZero.pdNoiseTexture.image.data, bytes1);

    Math.random = () => 0.999999;
    const aoOne = new ScaledGTAOPass(new THREE.Scene(), new THREE.PerspectiveCamera(), 64, 32, 0.5);
    assert.deepEqual(aoOne.pdNoiseTexture.image.data, bytes1);
  } finally {
    Math.random = origRandom;
  }

  const s1a = generateSeededPdNoise(64, 1);
  const s1b = generateSeededPdNoise(64, 1);
  const s2 = generateSeededPdNoise(64, 2);
  assert.deepEqual(s1a.image.data, s1b.image.data);
  assert.notDeepEqual(s1a.image.data, s2.image.data);
  assert.equal(s1a.wrapS, THREE.RepeatWrapping);
  assert.equal(s1a.wrapT, THREE.RepeatWrapping);
  assert.equal(s1a.format, THREE.RGBAFormat);
  assert.equal(s1a.type, THREE.UnsignedByteType);
  assert.ok(new Set(s1a.image.data).size > 16, 'noise texture must not be constant');
});

test('AO restores changed proxies and skips invisible branches', () => {
  const scene = new THREE.Scene(), hidden = new THREE.Group(), proxy = new THREE.Group();
  const original = new THREE.Group(), nested = new THREE.Points();
  scene.add(hidden, proxy, original);
  hidden.add(nested);
  hidden.visible = proxy.visible = false;
  const ao = new ScaledGTAOPass(scene, new THREE.PerspectiveCamera(), 64, 32, 0.5);
  ao.showNormalCells = (hide, show) => {
    hide.push(original); show.push(proxy);
    original.visible = false; proxy.visible = true;
  };
  ao.renderOverride = () => assert.ok(nested.visible && proxy.visible && !original.visible);
  ao.renderPass = () => {};
  ao.render({ shadowMap: {} }, null, null);
  assert.ok(nested.visible && !hidden.visible && !proxy.visible && original.visible);
});

test('hidden presentation groups update the entire subtree on reshow', async () => {
  const { updateVisibleGroup } = await import('../src/visible_group.js');
  const parent = new THREE.Group(), holder = new THREE.Group(), child = new THREE.Group();
  holder.updateMatrixWorld = updateVisibleGroup;
  parent.add(holder); holder.add(child);
  holder.visible = false; parent.position.x = 3;
  parent.updateMatrixWorld(true);
  assert.equal(child.matrixWorld.elements[12], 0);
  parent.matrixAutoUpdate = holder.matrixAutoUpdate = false;
  holder.visible = true;
  parent.updateMatrixWorld();
  assert.equal(child.matrixWorld.elements[12], 3);
});

test('normal pass reuses world transforms and restores automatic updates on failure', () => {
  const scene = new THREE.Scene();
  const ao = new ScaledGTAOPass(scene, new THREE.PerspectiveCamera(), 64, 32, 0.5);
  ao.renderOverride = () => {
    assert.equal(scene.matrixWorldAutoUpdate, false);
    throw new Error('interrupted normals');
  };
  for (const auto of [true, false]) {
    scene.matrixWorldAutoUpdate = auto;
    assert.throws(() => ao.render({ shadowMap: {} }), /interrupted normals/);
    assert.equal(scene.matrixWorldAutoUpdate, auto);
  }
});
