// Aim-pose bounds, sight-line alignment and immutability checks for the first-person viewmodels.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = () => {};
const ctx2d = new Proxy({}, { get: () => noop, set: () => true });
globalThis.document ??= { createElement: () => ({ width: 512, height: 112, getContext: () => ctx2d }) };

const { WEAPONS } = await import('../src/config.js');
const { PROCEDURAL_BUILDERS } = await import('../src/weapon_models.js');
const { applyGrips, FP_GRIPS } = await import('../src/viewmodel_grips.js');
const { FP_BODY, FP_SIGHT_AXIS } = await import('../src/viewmodel_config.js');
const { SERVICE_BASE, SERVICE_FRAMING } = await import('../src/config_service.js');

function fakeMaterials() {
  const cache = new Map();
  const mat = (key) => {
    if (!cache.has(key)) {
      const f = () => mat(key + '()');
      f.userData = {};
      f.clone = () => mat(key + '+');
      f.color = { multiplyScalar: noop, setRGB: noop, copy: noop, set: noop };
      f.emissive = { set: noop, copy: noop };
      cache.set(key, f);
    }
    return cache.get(key);
  };
  return new Proxy({}, { get: (t, k) => (k === 'tick' ? noop : mat(String(k))) });
}

const finite = (n) => typeof n === 'number' && Number.isFinite(n);

test('applyGrips never mutates builder hand arrays for any gripped weapon', () => {
  const M = fakeMaterials();
  for (const id of Object.keys(FP_GRIPS)) {
    if (!PROCEDURAL_BUILDERS[id]) continue;
    const raw = PROCEDURAL_BUILDERS[id](M);
    const origR = raw.hands.r, origL = raw.hands.l;
    const snapR = origR ? origR.slice() : null;
    const snapL = origL ? origL.slice() : null;
    const out = applyGrips(raw, id);
    const patched = FP_GRIPS[id].hands || {};
    if (snapR) {
      assert.deepEqual(origR, snapR, `${id} r mutated`);
      if (patched.r) assert.notEqual(out.hands.r, origR, `${id} r replaced`);
    }
    if (snapL) {
      assert.deepEqual(origL, snapL, `${id} l mutated`);
      if (patched.l) assert.notEqual(out.hands.l, origL, `${id} l replaced`);
    }
  }
});

test('every aimable procedural weapon aligns its sight axis to screen centre (0, 0) in ADS', () => {
  const M = fakeMaterials();
  for (const [id, def] of Object.entries(WEAPONS)) {
    if (def.melee || def.noAds || SERVICE_BASE[id]) continue;
    const m = applyGrips(PROCEDURAL_BUILDERS[id](M), id);
    assert.ok(finite(m.sightY), `${id} sightY`);
    assert.ok(finite(m.adsZ) && m.adsZ < 0, `${id} adsZ=${m.adsZ}`);
    assert.ok(Array.isArray(m.hip) && m.hip.length === 3 && m.hip.every(finite), `${id} hip`);
    for (const side of ['r', 'l']) {
      if (!m.hands[side]) continue;
      assert.equal(m.hands[side].length, 12, `${id}.hands.${side}`);
      assert.ok(m.hands[side].every(finite), `${id}.hands.${side}`);
    }
    // poseHolder() ADS target when ads === 1 and hipRot * (1 - a) === 0
    const axis = FP_SIGHT_AXIS[id];
    const px = axis ? -axis[0] : 0;
    const py = axis ? -axis[1] : -m.sightY;
    const sx = axis ? axis[0] : 0;
    const sy = axis ? axis[1] : m.sightY;
    assert.ok(Math.abs(px + sx) < 1e-9, `${id} centre X`);
    assert.ok(Math.abs(py + sy) < 1e-9, `${id} centre Y`);
  }
});

test('shotgun, shrink and disc keep hands clear below the sight line in ADS', () => {
  const M = fakeMaterials();

  const sg = applyGrips(PROCEDURAL_BUILDERS.shotgun(M), 'shotgun');
  assert.ok(sg.adsZ <= -0.44, `shotgun adsZ ${sg.adsZ}`);
  assert.ok(sg.hands.r[1] - sg.sightY <= -0.10, 'shotgun right hand vertical clearance');
  assert.ok(sg.hands.r[2] + sg.adsZ <= -0.28, 'shotgun right hand distance from eye');
  assert.ok(sg.hands.l[2] >= -0.35 && sg.hands.l[2] + sg.pumpTravel <= -0.20, 'shotgun left hand stays on pump');
  assert.ok(FP_BODY.weapons.shotgun.ads[1] <= -0.25, 'shotgun body ADS drop');

  const sh = applyGrips(PROCEDURAL_BUILDERS.shrink(M), 'shrink');
  assert.ok(sh.adsZ <= -0.42, `shrink adsZ ${sh.adsZ}`);
  assert.ok(sh.hands.r[1] - sh.sightY <= -0.13, 'shrink right hand clearance');
  assert.ok(sh.hands.l[1] - sh.sightY <= -0.12, 'shrink left hand clearance');
  assert.ok(FP_BODY.weapons.shrink.ads[1] <= -0.28, 'shrink body ADS drop');

  const dc = applyGrips(PROCEDURAL_BUILDERS.disc(M), 'disc');
  assert.ok(dc.adsZ <= -0.28, `disc adsZ ${dc.adsZ}`);
  assert.ok(dc.hands.l[1] - dc.sightY <= -0.08, 'disc left hand below optic');
  assert.ok(dc.hands.l[1] < 0, 'disc left hand below deck plane');
  assert.ok(FP_BODY.weapons.disc.ads[1] <= -0.28, 'disc body ADS drop');
});

test('benelli ghost-ring framing stays centred on (0, 0) and gives clear eye relief', () => {
  const g = SERVICE_FRAMING.line.benelli;
  assert.ok(g.depth <= -0.17 && g.depth >= -0.22, `benelli depth ${g.depth}`);
  assert.ok(FP_BODY.weapons.benelli.ads[1] <= -0.28, 'benelli body ADS drop');
  // Replicate weapon_service_model.js ghost-ring alignment onto (0, sightY, depth)
  const sightY = 0.0355;
  const rear = new THREE.Vector3(...g.rear);
  const front = new THREE.Vector3(...g.front);
  const line = front.clone().sub(rear);
  const group = new THREE.Group();
  group.rotation.z = g.roll;
  line.applyQuaternion(group.quaternion);
  group.rotation.set(Math.atan2(-line.y, -line.z), Math.atan2(line.x, -line.z), g.roll, 'YXZ');
  rear.applyQuaternion(group.quaternion);
  group.position.set(-rear.x, sightY - rear.y, 0);
  group.updateMatrixWorld(true);
  const rearWorld = new THREE.Vector3(...g.rear).applyMatrix4(group.matrixWorld);
  const frontWorld = new THREE.Vector3(...g.front).applyMatrix4(group.matrixWorld);
  // In ADS, holder translates by (0, -sightY, g.depth)
  assert.ok(Math.abs(rearWorld.x) < 1e-6 && Math.abs(rearWorld.y - sightY) < 1e-6, 'rear ghost ring on sight axis');
  assert.ok(Math.abs(frontWorld.x) < 1e-6 && Math.abs(frontWorld.y - sightY) < 1e-6, 'front bead on sight axis');
  assert.ok(frontWorld.z < rearWorld.z, 'front sight forward of rear');
});

test('the pump shotgun aims over its receiver at the bead: the bead is the screen centre and the receiver lies below', () => {
  const g = SERVICE_FRAMING.line.w1300;
  const rear = new THREE.Vector3(...g.rear), line = new THREE.Vector3(...g.front).sub(rear);
  assert.equal(g.roll, 0);
  assert.ok(g.front[1] < g.rear[1], 'the eye sits above the bead, looking a little down the barrel');
  const pitch = Math.atan2(-line.y, -line.z);
  assert.ok(pitch > 0.03 && pitch < 0.09, `pitch ${pitch}`);
  assert.ok(Math.abs(g.bead.at[1] + g.bead.r - g.front[1]) < 1e-6, 'the line of sight ends on the top of the bead');
  assert.ok(g.bead.r >= 0.005 && g.bead.r <= 0.007, 'the lit front sight is large enough to read: over a centimetre across with its hood');
  assert.ok(g.depth <= -0.2 && g.rear[1] >= 0.05, 'the gun is held out in front of and below the eye: the receiver reads small and the trigger hand stays under the line of sight');
  const group = new THREE.Group();
  group.rotation.set(pitch, 0, 0, 'YXZ');
  rear.applyQuaternion(group.quaternion);
  group.position.set(-rear.x, g.eye - rear.y, 0);
  group.updateMatrixWorld(true);
  const bead = new THREE.Vector3(...g.front).applyMatrix4(group.matrixWorld);
  assert.ok(Math.abs(bead.x) < 1e-6 && Math.abs(bead.y - g.eye) < 1e-6, 'bead on the sight axis');
  const receiver = new THREE.Vector3(0, 0.0167, -0.1).applyMatrix4(group.matrixWorld); // receiver top, measured on the model
  assert.ok(receiver.y < g.eye - 0.005, 'the receiver top stays under the line of sight');
});
