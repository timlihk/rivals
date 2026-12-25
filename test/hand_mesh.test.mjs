// The first-person arm mesh (assets/hands/arm_mesh.js) on its skeleton (src/viewmodel_hand.js): it must agree with
// the hand proportions the grips are fitted with, or fingers float off the weapons or sink into them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/bot_sim.mjs';

const { armGeometry, ARM_BONES, ARM_RIG } = await import('../src/viewmodel_arm_mesh.js');
const { Glove } = await import('../src/viewmodel_hand.js');
const { gloveMaterial, setOilskin } = await import('../src/viewmodel_glove.js');
const { HAND, emptyFit, fingerChain, flexSide } = await import('../src/viewmodel_hand_pose.js');

const fitWith = (curls) => {
  const f = emptyFit(), d = [0.5, 0.8, -0.33], l = Math.hypot(...d), dir = d.map((v) => v / l);
  return { ...f, fingers: f.fingers.map(() => curls), lean: [0, 0, 0, 0], thumb: { ...f.thumb, dir, e: flexSide(dir, [0, 0, -1]), curls: [0.1, 0.1] } };
};
// Skinned positions (hand frame) of the vertices carried mostly by one bone.
function carried(glove, bone) {
  const { skinIndex, skinWeight, position } = glove.mesh.geometry.attributes, out = [];
  glove.group.updateMatrixWorld(true);
  for (let v = 0; v < position.count; v++) for (let k = 0; k < 4; k++) {
    if (skinIndex.getComponent(v, k) === bone && skinWeight.getComponent(v, k) > 0.9) {
      out.push(glove.mesh.applyBoneTransform(v, new THREE.Vector3().fromBufferAttribute(position, v)));
    }
  }
  return out;
}
const distal = (i) => ARM_BONES.digits + i * ARM_BONES.perDigit + 2;

test('mesh data: every vertex is fully weighted to existing bones, normals are unit', () => {
  const g = armGeometry(1), { skinIndex, skinWeight, normal, position } = g.attributes, n = new THREE.Vector3();
  assert.ok(position.count > 4000 && g.index.count / 3 < 17000);
  for (let v = 0; v < position.count; v++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) { sum += skinWeight.getComponent(v, k); assert.ok(skinIndex.getComponent(v, k) < ARM_BONES.count); }
    assert.ok(Math.abs(sum - 1) < 1e-6, `weights ${sum}`);
    assert.ok(Math.abs(n.fromBufferAttribute(normal, v).length() - 1) < 0.01);
  }
});

test('the right arm is the mirror image and faces outward too', () => {
  const l = armGeometry(1), r = armGeometry(-1), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let v = 0; v < l.attributes.position.count; v += 97) assert.equal(r.attributes.position.getX(v), -l.attributes.position.getX(v));
  for (const g of [l, r]) {
    let out = 0, all = 0;
    for (let i = 0; i < g.index.count; i += 3) {
      const [p, q, s] = [0, 1, 2].map((k) => g.index.getX(i + k));
      a.fromBufferAttribute(g.attributes.position, p); b.fromBufferAttribute(g.attributes.position, q).sub(a); c.fromBufferAttribute(g.attributes.position, s).sub(a);
      if (b.cross(c).lengthSq() < 1e-16) continue;
      all++;
      if (b.dot(n.fromBufferAttribute(g.attributes.normal, p)) > 0) out++;
    }
    assert.ok(out / all > 0.98, `outward faces ${out / all}`);
  }
});

test('finger ends follow the fitted joint chain, open and closed, on both hands', () => {
  for (const ts of [1, -1]) {
    const glove = new Glove(ts, 'lite');
    for (const curls of [[0, 0, 0], [0.5, 0.6, 0.4], [1.1, 1.3, 0.7]]) {
      glove.pose(fitWith(curls));
      HAND.fingers.forEach((f, i) => {
        const chain = fingerChain(f, ts, 0, curls), pts = carried(glove, distal(i));
        assert.ok(pts.length > 10);
        const mid = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
        const a = new THREE.Vector3(...chain.slice(6, 9)), tip = new THREE.Vector3(...chain.slice(9, 12));
        const near = new THREE.Line3(a, tip).closestPointToPoint(mid, true, new THREE.Vector3());
        assert.ok(near.distanceTo(mid) < 0.006, `finger ${i} is ${near.distanceTo(mid)} m off its bone`);
        const reach = Math.max(...pts.map((p) => p.distanceTo(tip)));
        assert.ok(reach < 0.035, `finger ${i} reach ${reach}`);
      });
    }
  }
});

test('the palm surface lies where grips are seated', () => {
  const p = armGeometry(1).attributes.position, cells = new Map();
  for (let v = 0; v < p.count; v++) {
    const x = p.getX(v), y = p.getY(v);
    if (y < 0.03 || y > 0.08 || x < -0.03 || x > 0.01) continue; // the flat of the palm, without the ball of the thumb
    const k = Math.floor(x / 0.01) + ':' + Math.floor(y / 0.01);
    cells.set(k, Math.min(cells.get(k) ?? 0, p.getZ(v)));
  }
  const z = [...cells.values()].filter((v) => v < -0.01).sort((a, b) => a - b), mid = z[z.length >> 1];
  assert.ok(z.length > 12);
  assert.ok(Math.abs(mid - HAND.palm.zPalm) < 0.003, `palm at ${mid}`);
  assert.ok(z[0] > HAND.palm.zPalm - 0.007, `deepest ${z[0]}`);
});

test('forearm and upper arm reach the rig\'s elbow and shoulder', () => {
  const glove = new Glove(1, 'lite'), parent = new THREE.Group();
  const W = new THREE.Vector3(0.1, -0.1, -0.4), E = new THREE.Vector3(0.05, -0.3, -0.2), S = new THREE.Vector3(-0.1, -0.2, 0.1);
  glove.place(parent, W, new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0), 1, E, S);
  const at = (bone, y) => new THREE.Vector3(0, y, 0).applyMatrix4(glove.bones[bone].matrixWorld);
  assert.ok(at(ARM_BONES.root, 0).distanceTo(W) < 1e-6);
  assert.ok(at(ARM_BONES.upper, 0).distanceTo(E) < 1e-6);
  const down = at(ARM_BONES.upper, -1).sub(E).normalize();
  assert.ok(down.dot(S.clone().sub(E).normalize()) > 0.99999);
});

test('one program per detail class; the oilskin sleeve is a uniform, not a new material', () => {
  assert.equal(gloveMaterial('hd').customProgramCacheKey(), gloveMaterial('tablet').customProgramCacheKey());
  assert.notEqual(gloveMaterial('hd').customProgramCacheKey(), gloveMaterial('lite').customProgramCacheKey());
  const m = gloveMaterial('hd'), v = m.version;
  setOilskin(true); setOilskin(false);
  assert.equal(m.version, v);
  for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) assert.ok(m[k], `${k} present before the pictures load`);
});

test('the grips are fitted with the joints the mesh was skinned on', () => {
  const made = ARM_RIG.hand, near = (a, b, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.0006, `${what}: ${a} against ${b}`));
  HAND.fingers.forEach((f, i) => { near(f.k, made.k[i], 'knuckle ' + i); near(f.len, made.len[i], 'phalanges ' + i); });
  near(HAND.thumb.p, made.thumb, 'thumb base'); near(HAND.thumb.len, made.len[4], 'thumb');
});
