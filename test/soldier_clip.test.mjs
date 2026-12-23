import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationClip, AnimationMixer, Object3D, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three';
import { BONES, HIT_BOXES } from '../src/soldier_config.js';
import { ClipPlayer, isSecondaryBone } from '../src/soldier_clip.js';

const H = 0.7071067811865476;

function clips(spine, finger) {
  const idle = new AnimationClip('Idle', 1, [
    new QuaternionKeyframeTrack('Bip01_Spine.quaternion', [0, 1], [0, 0, 0, 1, 0, H, 0, H]),
    new QuaternionKeyframeTrack('Bip01_R_Finger1.quaternion', [0, 1], [0, 0, 0, 1, H, 0, 0, H]),
    new VectorKeyframeTrack('Bip01_Spine.position', [0, 1], [0, 1, 0, 0, 1.4, 0.2]),
  ]);
  const walk = new AnimationClip('Walk', 1, [
    new QuaternionKeyframeTrack('Bip01_Spine.quaternion', [0, 1], [0, 0, 0, 1, H, 0, 0, H]),
    new QuaternionKeyframeTrack('Bip01_R_Finger1.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, H, H]),
    new VectorKeyframeTrack('Bip01_Spine.position', [0, 1], [0, 0.8, 0, 0.3, 1.1, 0]),
  ]);
  const run = new AnimationClip('Run', 1, spine ? [
    new QuaternionKeyframeTrack('Bip01_Spine.quaternion', [0, 1], spine),
  ] : []);
  const sprint = new AnimationClip('Sprint', 1, finger ? [
    new QuaternionKeyframeTrack('Bip01_R_Finger1.quaternion', [0, 1], finger),
  ] : []);
  return [idle, walk, run, sprint];
}

function rig() {
  const root = new Object3D();
  const spine = new Object3D();
  spine.name = 'Bip01_Spine';
  spine.position.set(0, 1, 0);
  const box = new Object3D();
  box.position.set(0.2, 0.05, 0);
  const finger = new Object3D();
  finger.name = 'Bip01_R_Finger1';
  finger.position.set(0.4, 0, 0);
  root.add(spine);
  spine.add(box);
  spine.add(finger);
  return { root, spine, finger, box };
}

function qdot(a, b) {
  return Math.abs(a._x * b._x + a._y * b._y + a._z * b._z + a._w * b._w);
}

test('secondary bones are fingers and toes, never a hitbox parent', () => {
  for (const row of HIT_BOXES) assert.equal(isSecondaryBone(row[0]), false, row[0]);
  for (const side of [BONES.l, BONES.r]) {
    assert.equal(isSecondaryBone(side.toe), true);
    assert.equal(isSecondaryBone(side.foot), false);
    assert.equal(isSecondaryBone(side.hand), false);
    assert.equal(isSecondaryBone(side.clav), false);
    assert.equal(isSecondaryBone(side.upper), false);
    for (const chain of side.fingers) for (const name of chain) assert.equal(isSecondaryBone(name), true);
    for (const name of side.thumb) assert.equal(isSecondaryBone(name), true);
  }
});

test('baked blend matches AnimationMixer, including a short-weight bind fallback', () => {
  const set = clips();
  const a = rig();
  const mixer = new AnimationMixer(a.root);
  const actions = set.map((c) => mixer.clipAction(c));
  for (const action of actions) { action.play(); action.timeScale = 0; }
  actions[0].timeScale = 1;
  actions[0].setEffectiveWeight(0.25);
  actions[1].setEffectiveWeight(0.75);
  actions[2].setEffectiveWeight(0);
  actions[3].setEffectiveWeight(0);
  actions[0].time = 0.4;
  actions[1].time = 0.7;
  mixer.update(0);

  const b = rig();
  const player = new ClipPlayer(b.root, set);
  player.weights[0] = 0.25;
  player.weights[1] = 0.75;
  player.times[0] = 0.4;
  player.times[1] = 0.7;
  player.dt = 0;
  player.step();
  assert.ok(qdot(a.spine.quaternion, b.spine.quaternion) > 0.999, 'spine');
  assert.ok(qdot(a.finger.quaternion, b.finger.quaternion) > 0.999, 'finger');
  assert.ok(a.spine.position.distanceTo(b.spine.position) < 1e-5, 'spine position ' + a.spine.position.distanceTo(b.spine.position));

  const c = rig();
  const half = new ClipPlayer(c.root, set);
  half.weights[0] = 0.5;
  half.times[0] = 0.4;
  half.dt = 0;
  half.step();
  const mix = new AnimationMixer(rig().root);
  const idle = mix.clipAction(set[0]);
  idle.play();
  idle.timeScale = 0;
  idle.setEffectiveWeight(0.5);
  idle.time = 0.4;
  mix.update(0);
  const posed = mix.getRoot().getObjectByName('Bip01_Spine').quaternion;
  assert.ok(qdot(half.bones[0].quaternion, posed) > 0.999, 'bind fallback');
});

test('finger and toe LOD does not move a hitbox parented above them', () => {
  const set = clips();
  const full = rig();
  const near = new ClipPlayer(full.root, set);
  near.weights[0] = 1;
  near.times[0] = 0.8;
  near.dt = 0;
  near.detail = 0;
  near.step();

  const far = rig();
  const lod = new ClipPlayer(far.root, set);
  lod.weights[0] = 1;
  lod.dt = 0;
  lod.detail = 0;
  lod.times[0] = 0;
  lod.step();
  lod.detail = 2;
  lod.times[0] = 0.8;
  lod.step();

  assert.ok(qdot(full.spine.quaternion, far.spine.quaternion) > 0.999, 'spine still updates');
  assert.ok(qdot(full.finger.quaternion, far.finger.quaternion) < 0.99, 'finger holds');
  full.root.updateMatrixWorld(true);
  far.root.updateMatrixWorld(true);
  const a = new Vector3(), b = new Vector3();
  full.box.getWorldPosition(a);
  far.box.getWorldPosition(b);
  assert.ok(a.distanceTo(b) < 1e-5, 'hitbox world position ' + a.distanceTo(b));
  const fingerMoved = far.finger.quaternion.clone();
  far.finger.quaternion.set(0.2, 0.3, 0.4, 0.8).normalize();
  far.root.updateMatrixWorld(true);
  const c = new Vector3();
  far.box.getWorldPosition(c);
  assert.ok(b.distanceTo(c) < 1e-6, 'a finger cannot move the hitbox');
  assert.ok(qdot(fingerMoved, far.finger.quaternion) < 0.99);
});
