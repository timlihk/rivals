// Carried kit (src/soldier_kit.js) and the man's own carriage and head (src/soldier_gait.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { KIND_BITS, PATCH, PIECES, PIECE_STEP, kitBits, kitGeometry, kitTexel } from '../src/soldier_kit.js';
import { KIT, KIT_GEAR } from '../src/soldier_look_config.js';
import { FACE_COUNT, LOOK_GOGGLES, lookGeometry } from '../src/soldier_look.js';
import { LOOK_DEPTH_HIDE, LOOK_VERTEX_HIDE } from '../src/soldier_look_shader.js';
import { HIT_BOXES, GAIT_MAN, HEAD_LOOK } from '../src/soldier_config.js';
import { HeadLook, manGait } from '../src/soldier_gait.js';

const NAMES = ['Bip01_Pelvis', 'Bip01_Spine1', 'Bip01_Spine2', 'Bip01_Neck', 'Bip01_L_Thigh', 'Bip01_L_Calf', 'Bip01_R_Calf'];
function skeleton() {
  const bones = NAMES.map((name, i) => { const b = new THREE.Bone(); b.name = name; b.position.set(i === 5 ? 0.11 : i === 6 ? -0.11 : 0, 0, 0.5); return b; });
  for (const b of bones) b.updateMatrixWorld(true);
  return new THREE.Skeleton(bones);
}
function like() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(4), 4));
  return g;
}

test('kit bits: the same man carries the same kit everywhere, and the men differ', () => {
  const sets = new Set(), count = PIECES.map(() => 0);
  for (let f = 0; f < FACE_COUNT; f++) {
    const b = kitBits(f);
    assert.equal(b, kitBits(f));
    assert.ok(b >= 0 && b < 1 << PIECES.length);
    assert.ok((b << KIND_BITS) + 7 <= 255, 'kind and kit bits travel as one byte');
    sets.add(b);
    PIECES.forEach((_, i) => { if (b & (1 << i)) count[i]++; });
  }
  assert.ok(sets.size >= 16, 'only ' + sets.size + ' different kits');
  PIECES.forEach((p, i) => assert.ok(Math.abs(count[i] / FACE_COUNT - KIT_GEAR.share[p]) < 0.12, p + ' ' + count[i]));
  assert.equal(KIT_GEAR.kinds.length, KIT.kinds.length);
  for (let k = 1; k < KIT.kinds.length; k++) assert.equal(kitBits(7, k), KIT_GEAR.kinds[k], 'a co-op kind keeps one kit');
  assert.ok(KIT.kinds.length <= 1 << KIND_BITS);
});

test('kit geometry: every vertex names its piece, sits on the body, and is skinned to whole weights', () => {
  const g = kitGeometry(like(), new Float32Array([0, 0.2, 1.2, 0.13, 0.16, 1.3, 0.2, 0, 0.8, 0.11, -0.1, 0.5, -0.11, -0.1, 0.5, 0, 0.12, 0.95]), skeleton(), (u, v, out) => out.set(u, v));
  const look = g.attributes.look, pos = g.attributes.position, sw = g.attributes.skinWeight, seen = new Set();
  assert.ok(g.index.count / 3 < 1200, 'kit triangles ' + g.index.count / 3);
  for (let i = 0; i < pos.count; i++) {
    const w = look.array[i * 4 + 3];
    assert.ok(w % PIECE_STEP === 0 && w >= PIECE_STEP && w <= PIECES.length * PIECE_STEP);
    assert.ok(w / 255 < 0.29 && Math.abs(w - LOOK_GOGGLES) / 255 > 0.2, 'a piece must not read as goggles or the head island');
    seen.add(w / PIECE_STEP);
    assert.ok(Math.abs(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i) - 1) < 1e-6);
    assert.ok(pos.getZ(i) > 0.3 && pos.getZ(i) < 1.95 && Math.abs(pos.getX(i)) < 0.35 && Math.abs(pos.getY(i)) < 0.4, 'vertex off the body');
    for (const k of ['uv']) assert.ok(g.attributes[k].getX(i) >= 0 && g.attributes[k].getX(i) <= 1 && g.attributes[k].getY(i) >= 0 && g.attributes[k].getY(i) <= 1);
  }
  assert.equal(seen.size, PIECES.length);
  for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'look', 'kit', 'team', 'part']) assert.equal(g.attributes[name].count, pos.count, name);
});

test('the kit travels in the look attribute and the shaders fold away what a man does not carry', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  g.setAttribute('look', new THREE.Uint8BufferAttribute(new Uint8Array([0, 0, 0, 0, 0, 0, 0, PIECE_STEP]), 4, true));
  g.setIndex([0, 1, 1]);
  let face = 1;
  while (!kitBits(face)) face++;
  const v = lookGeometry(g, 0, face);
  assert.equal(v.attributes.look.array[0], kitBits(face) << KIND_BITS);
  assert.equal(v.attributes.look.array[7], PIECE_STEP, 'the piece number is the base geometry\'s');
  for (const src of [LOOK_VERTEX_HIDE, LOOK_DEPTH_HIDE]) assert.ok(src.includes('lookPiece') && src.includes('gl_Position = vec4(2., 2., 2., 1.)'));
  assert.ok(LOOK_DEPTH_HIDE.includes('lookFaceV ='), 'the shadow pass defines what the hide reads');
});

test('kit adds no hit volume: the volumes are the bone boxes, sixteen of them', () => {
  assert.equal(HIT_BOXES.length, 16);
  assert.ok(HIT_BOXES.every((b) => /^Bip01_/.test(b[0])));
});

test('the painted patch: every region has its own colour and nothing is out of range', () => {
  const mid = (r) => kitTexel((r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
  for (const r of Object.values(PATCH)) {
    const t = mid(r);
    assert.ok(t.rgb.every((c) => c >= 0 && c <= 1) && t.rough > 0.2 && t.rough <= 1);
  }
  const lum = (t) => t.rgb[0] + t.rgb[1] + t.rgb[2];
  assert.ok(lum(mid(PATCH.scarf)) > lum(mid(PATCH.pad)) * 2, 'scarf against knee pad');
  assert.ok(mid(PATCH.pad).rough < mid(PATCH.packFront).rough);
});

test('each man has his own carriage inside the configured ranges', () => {
  const seen = new Set();
  for (let f = 0; f < FACE_COUNT; f++) {
    const m = manGait(f);
    assert.deepEqual(m, manGait(f));
    for (const k of Object.keys(GAIT_MAN)) assert.ok(m[k] >= GAIT_MAN[k][0] && m[k] <= GAIT_MAN[k][1], k);
    seen.add(m.lean.toFixed(3) + m.swing.toFixed(3));
  }
  assert.ok(seen.size > FACE_COUNT * 0.9);
});

test('the head leads a turn, comes back, and only looks about once the weapon is quiet', () => {
  const h = new HeadLook(), dt = 1 / 60;
  for (let i = 0; i < 20; i++) h.update(dt, 3 * dt, 1, 0); // turning left at 3 rad/s, busy
  assert.ok(h.yaw > 0.2 && h.yaw <= HEAD_LOOK.maxLead + 1e-9, 'lead ' + h.yaw);
  for (let i = 0; i < 90; i++) h.update(dt, 0, 1, 0);
  assert.ok(Math.abs(h.yaw) < 0.01 && Math.abs(h.pitch) < 0.01, 'busy: eyes on the sights');
  let far = 0;
  for (let i = 0; i < 60 * 30; i++) { h.update(dt, 0, 0, 0); far = Math.max(far, Math.abs(h.yaw)); assert.ok(Math.abs(h.yaw) <= HEAD_LOOK.glance + 1e-6); }
  assert.ok(far > 0.1, 'a quiet man looks about: ' + far);
  h.update(0, 1, 0, 0); // a paused frame changes nothing
  const y = h.yaw;
  h.update(0, 1, 0, 0);
  assert.equal(h.yaw, y);
});
