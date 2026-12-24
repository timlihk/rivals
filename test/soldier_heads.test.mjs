// The men: head slots in the atlas, face numbers, the head island and goggle flags, and the face bones
// (src/soldier_look.js, src/soldier_atlas.js, src/soldier_face_rig.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { menuFace, FACE_COUNT, HEAD_COUNT, LOOK_GOGGLES, LOOK_ISLAND, OUTFITS, headOf, outfitOf, lookAttribute } from '../src/soldier_look.js';
import { FACE, GOGGLES, HEADS } from '../src/soldier_look_config.js';
import { ATLAS, ATLAS_W, ATLAS_H, headSlotRect } from '../src/soldier_atlas.js';
import { LOOK_VERTEX_HIDE, LOOK_VERTEX_PARS, LOOK_VERTEX_UV } from '../src/soldier_look_shader.js';
import { teamShader } from '../src/soldier_team_shader.js';
import { FaceRig, blinkAt, blinkGap } from '../src/soldier_face_rig.js';

test('every head has a slot of its own inside the atlas', () => {
  const rects = [...Object.values(ATLAS).map((a) => a.rect), ...HEADS.slots.map((_, i) => headSlotRect(i))];
  for (let i = 0; i < rects.length; i++) {
    const a = rects[i];
    assert.ok(a[0] >= 0 && a[1] >= 0 && a[0] + a[2] <= ATLAS_W && a[1] + a[3] <= ATLAS_H, 'rect ' + i + ' leaves the atlas');
    for (let j = i + 1; j < rects.length; j++) {
      const b = rects[j];
      assert.ok(a[0] >= b[0] + b[2] || b[0] >= a[0] + a[2] || a[1] >= b[1] + b[3] || b[1] >= a[1] + a[3], `rects ${i} and ${j} overlap`);
    }
  }
  assert.equal(HEAD_COUNT, HEADS.slots.length + 1);
  assert.ok(HEADS.tile[1] <= HEADS.tile[0]);
});

test('a face number is a head and an outfit', () => {
  assert.equal(FACE_COUNT, HEAD_COUNT * OUTFITS);
  assert.ok(FACE_COUNT <= 256, 'the face number travels as one byte');
  const seen = new Set();
  for (let f = 0; f < FACE_COUNT; f++) {
    const o = outfitOf(f);
    assert.ok(headOf(f) < HEAD_COUNT && o.shade >= 0 && o.shade < 4);
    seen.add([headOf(f), o.shade, o.goggles, o.vest, o.helmet].join());
  }
  assert.equal(seen.size, FACE_COUNT);
  assert.deepEqual(outfitOf(0), { shade: 0, goggles: true, vest: 0, helmet: 0, gloves: 0 });
  assert.equal(outfitOf(HEAD_COUNT * 4).goggles, false);
  assert.equal(outfitOf(HEAD_COUNT * 8).vest, 1);
  assert.equal(outfitOf(HEAD_COUNT * 16).helmet, 1);
});

test('the head island and the goggles are flagged on the head primitive only', () => {
  const v = HEADS.tile[1] / HEADS.tile[0];
  // three triangles: on the island, a mouth piece low in the box, a goggle part below the box and up high
  const uv = new THREE.Float32BufferAttribute([0.3, 0.2, 0.4, 0.2, 0.3, 0.3, 0.05, v - 0.04, 0.08, v - 0.04, 0.05, v - 0.01, 0.4, 0.8, 0.5, 0.8, 0.4, 0.9], 2);
  const z = [1.6, 1.6, 1.6, 1.62, 1.62, 1.62, GOGGLES.above + 0.03, GOGGLES.above + 0.03, GOGGLES.above + 0.03];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(z.flatMap((h) => [0, 0, h]), 3));
  g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const w = (a) => [0, 3, 6].map((i) => Math.round(a.getW(i) * 255));
  assert.deepEqual(w(lookAttribute(g, 'sm002_head', uv)), [LOOK_ISLAND, 0, LOOK_GOGGLES]);
  assert.deepEqual(w(lookAttribute(g, 'sm002_body', uv)), [0, 0, 0]);
});

test('the vertex stage moves the island to its slot and can fold the goggles away', () => {
  const body = ['common', 'uv_vertex', 'begin_vertex', 'project_vertex'].map((c) => `#include <${c}>`).join('\n');
  const s = { uniforms: {}, vertexShader: body, fragmentShader: body };
  teamShader(s);
  for (const part of [LOOK_VERTEX_PARS, LOOK_VERTEX_UV, LOOK_VERTEX_HIDE]) assert.ok(s.vertexShader.includes(part));
  assert.ok(s.vertexShader.indexOf('vMapUv += headUv') > s.vertexShader.indexOf('#include <uv_vertex>'));
  assert.ok(LOOK_VERTEX_PARS.startsWith(`const vec2 HEAD_UV[${HEAD_COUNT}]`));
  const first = HEADS.slots[0], head = ATLAS.sm002_head.rect;
  assert.ok(LOOK_VERTEX_PARS.includes(`vec2(${((first[0] - head[0]) / ATLAS_W).toFixed(6)},${((first[1] - head[1]) / ATLAS_H).toFixed(6)})`));
});

test('blink timing', () => {
  assert.equal(blinkAt(-1), 0); assert.equal(blinkAt(0), 0);
  assert.ok(Math.abs(blinkAt(FACE.blink.close) - 1) < 1e-9);
  assert.equal(blinkAt(FACE.blink.close + FACE.blink.open + 0.01), 0);
  assert.equal(blinkGap(0), FACE.blink.gap[0]); assert.equal(blinkGap(1), FACE.blink.gap[1]);
});

test('the face rig writes offsets from the bind pose and never accumulates', () => {
  const scene = new THREE.Group();
  const add = (name, x, y, z) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); scene.add(b); return b; };
  const lid = add('Bip01_LEyeBlinkTop', 0.11, 0.08, 0.03), jaw = add('Bip01_MJaw', 0.03, 0.01, 0);
  const rig = new FaceRig(scene, 3);
  // a blink comes within the longest gap and the lid returns
  let low = lid.position.x;
  for (let i = 0; i < 60 * (FACE.blink.gap[1] + 1); i++) { rig.update(1 / 60); low = Math.min(low, lid.position.x); }
  assert.ok(low < 0.11 - FACE.blink.top * 0.6, 'the lid came down');
  rig.jolt(1); rig.update(1 / 60);
  assert.ok(jaw.position.x < 0.03, 'the mouth opens on a hit');
  for (let i = 0; i < 120; i++) rig.update(1 / 60);
  assert.ok(Math.abs(jaw.position.x - 0.03) < 1e-4, 'and closes');
  for (let i = 0; i < 120; i++) rig.update(1 / 60, 1);
  assert.ok(lid.position.x < 0.11 - FACE.blink.top * 0.9, 'a fallen man keeps his eyes closed');
  rig.reset(); rig.t = 0; rig.next = 9; rig.update(1 / 60);
  assert.ok(Math.abs(lid.position.x - 0.11) < 1e-9);
  assert.equal(lid.position.y, 0.08);
});

test('the menu shows a man per map, the same one every visit', () => {
  const maps = ['pier', 'bridge', 'port', 'town', 'hkcentral', 'namwai', 'oceanpark', 'school', 'peak'];
  const faces = maps.map(menuFace);
  for (const f of faces) assert.ok(Number.isInteger(f) && f >= 0 && f < FACE_COUNT);
  assert.deepEqual(maps.map(menuFace), faces);
  assert.ok(new Set(faces.map(headOf)).size >= 5, 'several different men over the maps');
});
