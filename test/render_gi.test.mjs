// Baked indirect light: ray set and L1 visibility basis, probe grid, CPU volume sampling, the eye
// adaptation curve, occupancy voxels and the bake's march step count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fibonacciSphere, basisWeights, projectL1, visRatio, probeGrid, sampleVolume, exposureLift, adapt, envWeight, encodeDir, decodeDir, geomericsL1 } from '../src/gi_math.js';
import { voxelGrid, fillBox, voxelizeColliders, addCoverSlab, addGround, solidAt } from '../src/gi_voxels.js';
import * as THREE from 'three';
import { marchSteps } from '../src/gi_bake.js';
import { srgbToLin, boostChroma, splatSample, dilateAndPack, decodePacked555, buildAlbedoVolume } from '../src/gi_albedo.js';
import { RENDER } from '../src/config_render.js';
import { NONE } from '../src/weather_cover.js';

const near = (a, b, eps = 0.03) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const dirs = fibonacciSphere(256);
const W = basisWeights(dirs, 0.35);
// visibility values (weight already applied) for a predicate on directions
const vis = (open) => Array.from({ length: dirs.length / 3 }, (_, i) => {
  const d = [dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2]];
  return open(d) ? envWeight(d[1], 0.35) : 0;
});

test('fibonacci directions are unit length and cover the sphere evenly', () => {
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < dirs.length; i += 3) {
    near(Math.hypot(dirs[i], dirs[i + 1], dirs[i + 2]), 1, 1e-5);
    sx += dirs[i]; sy += dirs[i + 1]; sz += dirs[i + 2];
  }
  for (const s of [sx, sy, sz]) near(s / 256, 0, 0.01);
});

test('fully open space reads visibility 1 for every normal', () => {
  const f = projectL1(dirs, vis(() => true), W.wMax);
  for (const n of [[0, 1, 0], [1, 0, 0], [0, -1, 0], [0.6, 0.8, 0]]) near(visRatio(f.c0, f.c1, W, ...n), 1);
});

test('flat open ground: up-facing 1, walls see about the upper half of the light', () => {
  const f = projectL1(dirs, vis((d) => d[1] > 0), W.wMax);
  near(visRatio(f.c0, f.c1, W, 0, 1, 0), 1, 0.05);
  const wall = visRatio(f.c0, f.c1, W, 1, 0, 0);
  assert.ok(wall > 0.6 && wall < 0.85, 'wall ' + wall); // sky above is brighter than the ground below
  near(visRatio(f.c0, f.c1, W, 0, -1, 0), 0, 0.05);
});

test('a room with a window in +x: the wall facing the window sees more sky than the others', () => {
  const window = (d) => d[0] > 0.8 && Math.abs(d[1]) < 0.4;
  const f = projectL1(dirs, vis(window), W.wMax);
  const facing = visRatio(f.c0, f.c1, W, 1, 0, 0), away = visRatio(f.c0, f.c1, W, -1, 0, 0);
  assert.ok(facing > 0.1 && facing < 0.5, 'facing ' + facing);
  assert.ok(away < 0.05, 'away ' + away);
  assert.ok(facing > away);
});

test('probe grid covers the play area plus the margin, layers capped', () => {
  const g = probeGrid({ minX: -32, maxX: 32, minZ: -22, maxZ: 22 }, 40, RENDER.gi);
  assert.ok(g.x0 <= -32 - RENDER.gi.margin && g.x0 + g.nx * g.cell >= 32 + RENDER.gi.margin);
  assert.ok(g.z0 <= -22 - RENDER.gi.margin && g.z0 + g.nz * g.cell >= 22 + RENDER.gi.margin);
  assert.equal(g.ny, RENDER.gi.maxLayers);
  assert.equal(probeGrid({ minX: 0, maxX: 4, minZ: 0, maxZ: 4 }, 0.5, RENDER.gi).ny, 2);
});

test('volume sampling is exact at probe centres and linear between them, clamped outside', () => {
  const g = { x0: 0, y0: 0, z0: 0, nx: 2, ny: 2, nz: 2, cell: 1, cellY: 1 };
  const data = new Uint8Array(8 * 4);
  for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) for (let i = 0; i < 2; i++) data[((j * 2 + k) * 2 + i) * 4] = i ? 255 : 0;
  near(sampleVolume(g, data, 0.5, 0.5, 0.5, 0), 0, 1e-6);
  near(sampleVolume(g, data, 1.5, 0.5, 0.5, 0), 1, 1e-6);
  near(sampleVolume(g, data, 1.0, 1.0, 1.0, 0), 0.5, 1e-6);
  near(sampleVolume(g, data, 9, -3, 7, 0), 1, 1e-6);
  near(sampleVolume(g, data, 1.0, 1.0, 1.0, 1), 0, 1e-6);
});

test('exposure lift: none in daylight, grows with lost sky light, capped', () => {
  const c = RENDER.exposure;
  assert.equal(exposureLift(1, c), 0);
  assert.ok(exposureLift(0.5, c) > 0 && exposureLift(0.5, c) < exposureLift(0.25, c));
  assert.equal(exposureLift(0.001, c), Math.min(c.maxLift, -Math.log2(c.minVis) * c.strength));
  assert.ok(exposureLift(0, c) <= c.maxLift);
});

test('adaptation approaches the target at the right speed and never overshoots', () => {
  let ev = 0;
  for (let i = 0; i < 60; i++) ev = adapt(ev, 1, 2, 4, 1 / 60);
  near(ev, 1 - Math.exp(-2), 0.01);
  for (let i = 0; i < 600; i++) ev = adapt(ev, 0, 2, 4, 1 / 60);
  assert.ok(ev >= 0 && ev < 0.01);
});

test('voxels: colliders fill conservatively, boundary walls and bullet-pass rails do not', () => {
  const pg = probeGrid({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, 8, RENDER.gi);
  const vg = voxelGrid(pg, 0.5);
  voxelizeColliders(vg, [
    { minX: 0, maxX: 0.2, minY: 0, maxY: 3, minZ: -2, maxZ: 2 }, // thin wall: must not fall between voxels
    { minX: 5, maxX: 5.3, minY: 0, maxY: 20, minZ: -16, maxZ: 16 }, // boundary wall
    { minX: -5, maxX: -4, minY: 0, maxY: 1, minZ: 0, maxZ: 1, bulletPass: true },
  ]);
  assert.ok(solidAt(vg, 0.1, 1.5, 0));
  assert.ok(!solidAt(vg, 0.9, 1.5, 0));
  assert.ok(!solidAt(vg, 5.1, 2, 0));
  assert.ok(!solidAt(vg, -4.5, 0.5, 0.5));
  assert.ok(!solidAt(vg, 100, 1, 0)); // outside the grid is free
});

test('voxels: roof slab from the cover heights and solid ground below y = 0', () => {
  const pg = probeGrid({ minX: -4, maxX: 4, minZ: -4, maxZ: 4 }, 8, RENDER.gi);
  const vg = voxelGrid(pg, 0.5);
  const cover = { x0: -2, z0: -2, cell: 0.5, nx: 8, nz: 8, h: new Float32Array(64).fill(NONE) };
  cover.h[4 * 8 + 4] = 3.2;
  addCoverSlab(vg, cover);
  addGround(vg, 0);
  assert.ok(solidAt(vg, 0.2, 3.1, 0.2));
  assert.ok(!solidAt(vg, 0.2, 2.2, 0.2));
  assert.ok(solidAt(vg, 1, -0.4, 1));
  assert.ok(!solidAt(vg, 1, 0.3, 1));
  fillBox(vg, -1, 1, -1, -0.6, 1.4, -0.6);
  assert.ok(solidAt(vg, -0.8, 1.2, -0.8));
});

test('march step count reaches the ray length', () => {
  const g = RENDER.gi;
  const n = marchSteps(g.maxDist, g.stepMin, g.stepGrow);
  let t = g.stepMin * 0.5;
  for (let i = 0; i < n - 1; i++) t += g.stepMin + g.stepGrow * t;
  assert.ok(t > g.maxDist, 'reaches ' + t);
  assert.ok(n < 60, 'cheap enough: ' + n);
});

test('gi_albedo: sRGB conversion, chroma boost, streaming splat and 6-neighbour dilation', () => {
  near(srgbToLin(0), 0, 1e-6);
  near(srgbToLin(255), 1, 1e-6);
  assert.ok(srgbToLin(128) > 0.2 && srgbToLin(128) < 0.23);

  const [cr, cg, cb] = boostChroma(0.6, 0.2, 0.2, 1.25);
  assert.ok(cr > 0.6 && (cr - cg) > 0.44 && cr > cg && cr > cb, `${cr},${cg},${cb}`);

  const nx = 3, ny = 2, nz = 1;
  const rgba = new Uint8Array(nx * ny * nz * 4);
  const occ = new Uint8Array(nx * ny * nz).fill(255);
  occ[5] = 0;
  splatSample(rgba, nx, ny, nz, 0, 0, 0, 200, 40, 40);
  splatSample(rgba, nx, ny, nz, 0, 0, 0, 100, 20, 20);
  assert.equal(rgba[0], 150);
  assert.equal(rgba[3], 2);

  dilateAndPack(rgba, occ, nx, ny, nz, [0.3, 0.3, 0.3]);
  // Neighbour (1,0,0) inherits red tint from (0,0,0) and keeps occupancy 255 in alpha
  assert.equal(rgba[4], 150);
  assert.equal(rgba[7], 255);
  // Empty voxel (2,1,0) keeps occupancy 0 in alpha
  assert.equal(rgba[5 * 4 + 3], 0);

  const [pr, pg, pb] = decodePacked555(31 * 1024);
  near(pr, 1, 1e-3);
  near(pg, 0, 1e-3);
  near(pb, 0, 1e-3);
});

test('gi_math: encodeDir/decodeDir round-trip and Geomerics L1 energy conservation', () => {
  const [er, eg, eb] = encodeDir(0.6, -0.8, 0);
  const [dx, dy, dz] = decodeDir(er, eg, eb);
  near(dx, 0.6, 1e-6);
  near(dy, -0.8, 1e-6);
  near(dz, 0, 1e-6);

  // Isotropic r = 0 returns 1 for any normal
  near(geomericsL1(0, 0, 0, 0, 1, 0), 1, 1e-6);
  near(geomericsL1(0, 0, 0, -1, 0, 0), 1, 1e-6);

  // Directional lobe is non-negative everywhere, peaks toward r, and averages ~1 over the sphere
  for (const rMag of [0.3, 0.7, 1.0]) {
    let mean = 0;
    const n = dirs.length / 3;
    for (let i = 0; i < n; i++) {
      const v = geomericsL1(0, rMag, 0, dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2]);
      assert.ok(v >= 0, 'non-negative: ' + v);
      mean += v;
    }
    near(mean / n, 1, 0.02);
    const front = geomericsL1(0, rMag, 0, 0, 1, 0);
    const back = geomericsL1(0, rMag, 0, 0, -1, 0);
    assert.ok(front > 1.5 && back < (1 - rMag) / (1 + rMag) + 1e-6 && front > back, `r=${rMag} front=${front} back=${back}`);
  }
});

test('gi_albedo: buildAlbedoVolume splats mesh colour and respects metalness', () => {
  const vg = { x0: 0, y0: 0, z0: 0, nx: 4, ny: 4, nz: 4, cell: 1, occ: new Uint8Array(64) };
  vg.occ[(2 * 4 + 2) * 4 + 2] = 255;
  const geo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.8, 0.1, 0.1), metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(2.5, 2.5, 2.5);
  const grp = new THREE.Group();
  grp.add(mesh);
  const out = buildAlbedoVolume(vg, grp, [0.3, 0.3, 0.3], 1.0);
  const p = ((2 * 4 + 2) * 4 + 2) * 4;
  assert.ok(out[p] > 180 && out[p + 1] < 40 && out[p + 2] < 40, `got ${out[p]},${out[p + 1]},${out[p + 2]}`);
  assert.equal(out[p + 3], 255);
  geo.dispose(); mat.dispose();
});
