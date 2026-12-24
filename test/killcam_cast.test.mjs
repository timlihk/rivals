// The kill replay's stand-ins (src/killcam_cast.js) are in the scene only while a replay plays: between replays
// the live game's scene graph is exactly as without the replay (every object in it, hidden or not, costs its
// matrix walk each frame; mp-test streaks failed 11 of 31 runs on the branch while they idled in the scene).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/map_harness.mjs'; // the embedded .glb imports resolve to stubs

const { KillcamCast } = await import('../src/killcam_cast.js');

const fake = () => ({ root: new THREE.Group(), revive() {} });
const game = () => ({ scene: new THREE.Scene(), MM: {}, roster: { list: [] }, specials: null, nades: null, proj: null });

test('stand-ins are built off the scene, join it for a replay and leave it at its end', () => {
  const g = game(), cast = new KillcamCast(g, fake);
  for (let i = 0; i < 5; i++) cast.grow(3);
  assert.equal(cast.list.length, 3, 'one per call, up to n');
  assert.equal(g.scene.children.length, 0, 'idle: nothing of the replay in the scene');
  cast.attach();
  assert.equal(g.scene.children.length, 3, 'a replay: the stand-ins are in the scene');
  cast.attach();
  assert.equal(g.scene.children.length, 3, 'attach twice adds nothing');
  cast.reset();
  assert.equal(g.scene.children.length, 0, 'the replay ended: out of the scene again');
});

test('a new arena drops the old stand-ins from the old scene', () => {
  const g = game(), cast = new KillcamCast(g, fake);
  cast.grow(2); cast.grow(2); cast.attach();
  const old = g.scene;
  g.scene = new THREE.Scene();
  cast.grow(2);
  assert.equal(old.children.length, 0);
  assert.equal(g.scene.children.length, 0);
  assert.equal(cast.list.length, 1);
});

test('a stand-in takes the recorded soldier\'s face and kit, once per change', () => {
  const calls = [];
  const man = () => ({ root: new THREE.Group(), revive() {}, setTeam() {}, setGun() {}, update() {},
    setFaceNumber(f) { calls.push(['face', f]); }, setKind(k) { calls.push(['kind', k]); } });
  const g = game(), cast = new KillcamCast(g, man);
  cast.grow(1);
  const p = { x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, flags: 4, crouch: 0 };
  cast.put(0, p, 0, 'ar', 0.016, { face: 17, kind: 'heavy' });
  cast.put(0, p, 0, 'ar', 0.016, { face: 17, kind: 'heavy' });
  assert.deepEqual(calls, [['face', 17], ['kind', 'heavy']]);
  cast.put(0, p, 0, 'ar', 0.016, { face: 3, kind: null });
  assert.equal(calls.length, 4);
  cast.put(0, p, 0, 'ar', 0.016); // no look given: as before
  assert.equal(calls.length, 4);
});
