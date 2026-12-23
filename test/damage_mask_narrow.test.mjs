// maskFor narrows the skin to the mark's rectangle before its 32x32 samples (on peak one new mark
// cost 80-150 ms of a frame scanning whole grid cells and every big triangle per sample). The narrowing must
// never change a mask: compared here against the plain per-sample lookup on dense random skins.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skinFrom, sampleAt, maskFor, GLASS, FINISH_CODE } from '../src/damage_skin.js';
import { DAMAGE } from '../src/config_damage.js';
import { FRAMES } from '../src/damage_marks.js';

const S = DAMAGE.skin;
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;

// the mask the way it was computed before the narrowing: every sample on the whole skin
function referenceMask(sk, rec) {
  const n = S.mask, out = new Uint8Array(n * n), F = FRAMES[rec.f];
  const cu = dot(F.u, rec.x, rec.y, rec.z), cv = dot(F.v, rec.x, rec.y, rec.z), cw = dot(F.n, rec.x, rec.y, rec.z);
  const flat = rec.f === 2 ? S.flatFloor : S.flatWall;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = cu + rec.u0 + (i + 0.5) / n * (rec.u1 - rec.u0), v = cv + rec.v0 + (j + 0.5) / n * (rec.v1 - rec.v0);
    const s = sampleAt(sk, rec.f, u, v, cw - S.tolerance, cw + S.tolerance);
    out[j * n + i] = (s ? s.code !== GLASS && Math.abs(s.w - cw) < flat : rec.f === 2) ? 255 : 0;
  }
  return out;
}

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// a bumpy floor (y up, many small triangles), a wall with recesses and glass at x = 5, and big ground sheets
function denseSkin(seed) {
  const r = rng(seed), pos = [], meta = [];
  const codes = [FINISH_CODE.concrete, FINISH_CODE.brick, GLASS, FINISH_CODE.plaster];
  const quad = (a, b, c, d, code) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); meta.push(code, code); };
  const floor = (a, b, c, d, code) => quad(a, d, c, b, code); // wound to face up (+y, face 2)
  for (let i = 0; i < 40; i++) for (let k = 0; k < 40; k++) {
    const x = i * 0.25, z = -k * 0.25, y = (r() - 0.5) * 0.3, s = 0.25;
    floor([x, y, z], [x, y, z - s], [x + s, y, z - s], [x + s, y, z], codes[(r() * 4) | 0]);
  }
  for (let i = 0; i < 30; i++) for (let k = 0; k < 20; k++) {
    const z = -i * 0.3, y = k * 0.3, x = 5 + (r() < 0.3 ? (r() - 0.5) * 0.4 : 0), s = 0.3;
    quad([x, y, z], [x, y, z - s], [x, y + s, z - s], [x, y + s, z], codes[(r() * 4) | 0]);
  }
  floor([-200, -0.05, 200], [-200, -0.05, -200], [200, -0.05, -200], [200, -0.05, 200], FINISH_CODE.dirt);
  floor([10, 0.1, -10], [10, 0.1, -30], [30, 0.1, -30], [30, 0.1, -10], GLASS); // 20 m: indexed as big too
  return skinFrom(new Float32Array(pos), new Int16Array(meta));
}

test('the narrowed mask equals the per-sample lookup on floors and walls', () => {
  for (const seed of [1, 7, 42]) {
    const sk = denseSkin(seed), r = rng(seed + 100);
    for (let m = 0; m < 60; m++) {
      const wall = m % 2 === 1, rad = 0.05 + r() * 0.6;
      const rec = wall
        ? { f: 0, x: 5 + (r() - 0.5) * 0.2, y: r() * 5, z: -r() * 8, r: rad, u0: -rad, u1: rad, v0: -rad * (0.5 + r()), v1: rad, c: 0, k: 0, seed: m }
        : { f: 2, x: r() * 9.5, y: (r() - 0.5) * 0.3, z: -r() * 9.5, r: rad, u0: -rad * (0.5 + r()), u1: rad, v0: -rad, v1: rad, c: 0, k: 0, seed: m };
      assert.deepEqual(maskFor(sk, rec), referenceMask(sk, rec), `seed ${seed} mark ${m} face ${rec.f}`);
    }
  }
});

test('a mark that only a big ground sheet holds keeps its mask', () => {
  const sk = denseSkin(5);
  for (const [x, y, z, seen] of [[20, -0.05, -20, false], [-30, -0.05, 15, true], [20, 0.1, -20, false], [-50, -0.05, -60, true]]) {
    const rec = { f: 2, x, y, z, r: 0.5, u0: -0.5, u1: 0.5, v0: -0.5, v1: 0.5, c: 0, k: 0, seed: 1 };
    const ref = referenceMask(sk, rec);
    assert.ok(ref.every((b) => b === (seen ? 255 : 0)), 'the dirt sheet is seen except under the glass one');
    assert.deepEqual(maskFor(sk, rec), ref);
  }
});

test('a mark at a grid-cell corner and on a triangle edge keeps the same mask', () => {
  const sk = denseSkin(3);
  for (const [x, z] of [[2, -2], [4, -4], [2.25, -0.5], [0.5, -2.0000001]]) {
    const rec = { f: 2, x, y: 0, z, r: 0.4, u0: -0.4, u1: 0.4, v0: -0.4, v1: 0.4, c: 0, k: 0, seed: 1 };
    assert.deepEqual(maskFor(sk, rec), referenceMask(sk, rec));
  }
});
