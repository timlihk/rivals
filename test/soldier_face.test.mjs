// Face bake, eye patch, vest islands and look variants (src/soldier_face.js, src/soldier_look.js).
import { KIND_BITS, kitBits } from '../src/soldier_kit.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { eyeTexel, lensMask, skinShare, bakeHeadPixels, bakeHeadRoughness, paintEye } from '../src/soldier_face.js';
import { islandsInside, lookAttribute, lookGeometry, kindIndex, faceOf, FACE_COUNT } from '../src/soldier_look.js';
import { EYE, KIT, LENS, SKIN, VEST } from '../src/soldier_look_config.js';
import { LOOK_PARS, LOOK_PAINT } from '../src/soldier_look_shader.js';
import { ATLAS, ATLAS_W, ATLAS_H, eyeUV } from '../src/soldier_atlas.js';
import { teamShader } from '../src/soldier_team_shader.js';
import { clothShader } from '../src/soldier_cloth_shader.js';
import { COOP } from '../src/config_coop.js';

const lum = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;

test('the painted eye has a dark pupil, a coloured iris, a pale white and a glint', () => {
  assert.ok(lum(eyeTexel(0, 0)) < 0.05);
  const iris = eyeTexel(EYE.iris * 0.6, 0.5), white = eyeTexel(EYE.iris + 4, 0);
  assert.ok(iris[0] > iris[2] * 1.5, 'brown iris');
  assert.ok(lum(white) > 0.4 && lum(white) > lum(iris) * 2);
  assert.ok(lum(eyeTexel(0, -EYE.iris * 2.5)) < lum(eyeTexel(0, EYE.iris * 2.5)), 'shaded under the upper lid');
  assert.ok(lum(eyeTexel(EYE.iris, 0)) < lum(iris), 'limbal ring is darker than the iris');
  assert.ok(lum(eyeTexel(...EYE.glint.at)) > 0.7);
  const px = new Uint8Array(32 * 32 * 4);
  paintEye(px, 32);
  assert.equal(px[3], 255);
  assert.ok(px[(16 * 32 + 16) * 4] < 20, 'pupil at the centre of the patch');
});

test('the eye patch is free atlas space and the eye island maps into it', () => {
  const e = ATLAS.eye.rect;
  assert.ok(e[0] + e[2] <= ATLAS_W && e[1] + e[3] <= ATLAS_H);
  for (const [name, a] of Object.entries(ATLAS)) {
    if (name === 'eye') continue;
    const r = a.rect, apart = e[0] >= r[0] + r[2] || r[0] >= e[0] + e[2] || e[1] >= r[1] + r[3] || r[1] >= e[1] + e[3];
    assert.ok(apart, 'eye patch overlaps ' + name);
  }
  assert.deepEqual(eyeUV(EYE.centre[0] / 512, EYE.centre[1] / 512), [0.5, 0.5]);
  const edge = eyeUV((EYE.centre[0] + EYE.radius) / 512, EYE.centre[1] / 512);
  assert.ok(Math.abs(edge[0] - 1) < 1e-9);
});

test('the lens mask covers both lenses and leaves the nose bridge and the frame', () => {
  const [x0, y0, x1, y1] = LENS.box, my = (y0 + y1) / 2;
  assert.equal(lensMask(x0 + 30, my), 1);
  assert.equal(lensMask(x1 - 30, my), 1);
  assert.equal(lensMask(LENS.notch.x, y1 - 3), 0);
  assert.equal(lensMask(x0 - 6, my), 0);
  assert.equal(lensMask((x0 + x1) / 2, y0 - 6), 0);
});

test('skin is told from hair, cloth and the mouth interior', () => {
  assert.equal(skinShare(0.45, 0.28, 0.2, 0.4, 0.3), 1);
  assert.equal(skinShare(0.06, 0.05, 0.05, 0.4, 0.1), 0); // hair
  assert.equal(skinShare(0.4, 0.42, 0.38, 0.4, 0.3), 0);   // grey strap
  assert.equal(skinShare(0.45, 0.28, 0.2, 0.4, 0.8), 0);   // below the head island
  assert.equal(skinShare(0.45, 0.2, 0.2, 0.1, 0.7), 0);    // mouth interior
  const stubble = skinShare(0.14, 0.1, 0.08, 0.4, 0.3);
  assert.ok(stubble > 0 && stubble < 1);
});

test('the head bake sharpens skin only, darkens the lens and writes the masks', () => {
  const w = 512, h = 512, col = new Uint8Array(w * h * 4), nor = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const x = p % w, y = Math.floor(p / w), skin = y < 300, stripe = (x >> 2) % 2 ? 12 : 0;
    col.set(skin ? [120 + stripe, 78, 56, 255] : [110, 112, 108, 255], p * 4);
    nor.set([128, 128, 255, 255], p * 4);
  }
  const before = col.slice();
  const fields = bakeHeadPixels(col, nor, w, h);
  const at = (x, y) => (y * w + x) * 4;
  const contrast = (a) => Math.abs(a[at(203, 100)] - a[at(204, 100)]);
  assert.ok(contrast(col) > contrast(before), 'stripes on skin gain contrast');
  assert.notEqual(nor[at(203, 100)], 128, 'relief written on skin');
  assert.equal(nor[at(203, 480)], 128, 'no relief off the skin');
  const lx = (LENS.box[0] + 40) | 0, ly = ((LENS.box[1] + LENS.box[3]) / 2) | 0;
  assert.ok(col[at(lx, ly)] < before[at(lx, ly)] * 0.5, 'lens is dark glass');
  assert.equal(col[at(20, 500)], before[at(20, 500)]);
  const rw = 128, rough = new Uint8Array(rw * rw * 4).fill(160);
  bakeHeadRoughness(rough, rw, rw, fields, w, 4);
  const r = (x, y) => Array.from(rough.slice((y * rw + x) * 4, (y * rw + x) * 4 + 3));
  const skin = r(50, 25), lens = r(lx >> 2, ly >> 2), other = r(5, 125);
  assert.equal(skin[2], 255); assert.equal(skin[0], 0);
  assert.ok(Math.abs(skin[1] / 255 - SKIN.rough) < 0.2);
  assert.equal(lens[0], 255); assert.ok(lens[1] / 255 < 0.1);
  assert.deepEqual(other, [0, 160, 0]);
});

test('vest islands: only parts wholly inside the box', () => {
  const [u0, v0, u1, v1] = VEST.box, mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  const uv = new THREE.Float32BufferAttribute([mu, mv, mu + 0.01, mv, mu, mv + 0.01, /* inside */
    mu, mv, u1 + 0.05, mv, mu, mv + 0.01, /* crosses the edge */ 0.01, 0.01, 0.02, 0.01, 0.01, 0.02], 2);
  const index = new THREE.Uint16BufferAttribute([0, 1, 2, 3, 4, 5, 6, 7, 8], 1);
  assert.deepEqual(Array.from(islandsInside(index, uv, VEST.box)), [1, 1, 1, 0, 0, 0, 0, 0, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(27), 3));
  g.setIndex(index);
  const look = lookAttribute(g, VEST.material, uv);
  assert.equal(look.getZ(0), 1); assert.equal(look.getZ(4), 0);
  assert.equal(lookAttribute(g, 'sm002_head', uv).getZ(0), 0);
});

test('a look variant shares every buffer but `look` and is cached', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('look', new THREE.Uint8BufferAttribute(new Uint8Array([0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 4, true));
  g.setIndex([0, 1, 2]);
  g.userData.ranges = { a: [0, 3] };
  if (!kitBits(0, 0)) assert.equal(lookGeometry(g, 0, 0), g);
  const v = lookGeometry(g, 2, 5), x = 2 | (kitBits(5, 2) << KIND_BITS); // the kind and, above it, the kit bits
  assert.notEqual(v, g);
  assert.equal(v.attributes.position, g.attributes.position);
  assert.equal(v.index, g.index);
  assert.equal(v.userData.ranges, g.userData.ranges);
  assert.equal(v.userData.lookBase, g);
  assert.deepEqual(Array.from(v.attributes.look.array.slice(0, 8)), [x, 5, 255, 0, x, 5, 0, 0]);
  assert.equal(g.attributes.look.array[0], 0, 'the base is untouched');
  assert.equal(lookGeometry(g, 2, 5), v);
});

test('every co-op kind has kit colours, and ids spread over the faces', () => {
  for (const kind of Object.keys(COOP.kinds)) assert.ok(KIT.looks[kind], 'no kit for ' + kind);
  assert.deepEqual(Object.keys(KIT.looks), KIT.kinds);
  assert.equal(kindIndex('soldier'), 0); assert.equal(kindIndex(null), 0); assert.equal(kindIndex('nobody'), 0);
  assert.equal(kindIndex('heavy'), KIT.kinds.indexOf('heavy'));
  const seen = new Set();
  for (let id = 1; id <= 64; id++) { const f = faceOf(id); assert.ok(f >= 0 && f < FACE_COUNT); seen.add(f); }
  assert.ok(seen.size > 32);
  assert.equal(new Set([...seen].map((f) => f % 6)).size, 6, 'every head turns up');
  assert.equal(faceOf(7), faceOf(7));
  // kinds differ from the ordinary soldier where it shows: cloth or helmet
  for (const kind of KIT.kinds.slice(1)) { const l = KIT.looks[kind]; assert.ok(l.cloth[3] > 0.5 || l.helmet[3] > 0.5, kind); }
});

test('the look tables and the look attribute reach the soldier program', () => {
  const chunks = ['common', 'uv_vertex', 'begin_vertex', 'project_vertex', 'color_fragment', 'opaque_fragment',
    'dithering_fragment', 'fog_fragment', 'roughnessmap_fragment', 'normal_fragment_maps'];
  const body = chunks.map((c) => `#include <${c}>`).join('\n');
  const s = { uniforms: {}, vertexShader: body, fragmentShader: body };
  teamShader(s); clothShader(s);
  assert.ok(s.vertexShader.includes('attribute vec4 look;') && s.vertexShader.includes('vLook=look.xyz;'));
  assert.ok(s.fragmentShader.includes(LOOK_PARS) && s.fragmentShader.includes(LOOK_PAINT));
  assert.ok(LOOK_PARS.includes(`KIT_CLOTH[${KIT.kinds.length}]`) && !LOOK_PARS.includes('SKIN_TONE'));
  assert.ok(s.fragmentShader.indexOf('lookTex') < s.fragmentShader.indexOf('vec3 ink = diffuseColor.rgb'));
  assert.equal((s.fragmentShader.match(/vec\d kitThread/g) || []).length, 1);
});
