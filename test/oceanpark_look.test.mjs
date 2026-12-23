// Headland Park look: effect budgets and their switches, the generated noise, the sun, and the planting batch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { parkEffects, parseFxOverride } = await import('../src/oceanpark_fx.js');
const { noisePixels, parkPuddle } = await import('../src/oceanpark_noise.js');
const { PARK_SUN, PARK_LIGHT } = await import('../src/oceanpark_sky.js');
const { ATLAS } = await import('../src/oceanpark_leaves.js');
const { PlantingBatch } = await import('../src/oceanpark_planting.js');
const THREE = await import('three');

test('effects: every tier has every switch, and each lower tier costs no more than the one above', () => {
  const names = ['mirror', 'shafts', 'detail', 'caustics', 'wind'];
  for (const tier of ['high', 'tablet', 'medium', 'low', 'ultra']) for (const n of names) assert.equal(typeof parkEffects(tier)[n], 'number', `${tier}.${n}`);
  const order = ['high', 'tablet', 'medium', 'low'].map(parkEffects);
  for (let i = 1; i < order.length; i++) for (const n of ['mirror', 'shafts', 'shadow']) assert.ok(order[i][n] <= order[i - 1][n], n);
  assert.equal(parkEffects('low').mirror, 0);
  assert.equal(parkEffects('nonsense'), parkEffects('high'));
});

test('effects: the tablet tier keeps the look (reflection, shafts, detail, caustics, wind, bloom all on)', () => {
  const t = parkEffects('tablet');
  for (const n of ['mirror', 'shafts', 'detail', 'caustics', 'wind', 'bloomScale']) assert.ok(t[n] > 0, n);
  assert.equal(t.aoScale, 0, 'no screen-space AO on a tablet, as on the base tablet tier');
});

test('tiers: desktop trim shows on the desktop tiers only, and the tablet and low tiers take the cheap shader path', async () => {
  const { parkFullDetail, parkTrim, applyParkTier } = await import('../src/oceanpark_tier.js');
  for (const t of ['high', 'ultra', 'medium']) assert.equal(parkFullDetail(t), true, t);
  for (const t of ['tablet', 'low', 'nonsense']) assert.equal(parkFullDetail(t), false, t);
  assert.equal(parkEffects('high').fine, 1); assert.equal(parkEffects('ultra').fine, 1);
  assert.equal(parkEffects('tablet').fine, 0); assert.equal(parkEffects('low').fine, 0);
  const base = new THREE.MeshStandardMaterial(), trim = parkTrim(base);
  assert.notEqual(trim, base); assert.equal(trim.userData.parkTier, 'full'); assert.equal(trim.userData.noShadow, true);
  assert.equal(base.userData.parkTier, undefined, 'the shared material is not tagged');
  assert.equal(parkTrim(base), trim, 'one trim copy per material');
  const world = new THREE.Group(), a = new THREE.Mesh(new THREE.BufferGeometry(), trim), b = new THREE.Mesh(new THREE.BufferGeometry(), base);
  world.add(a, b);
  applyParkTier(world, 'tablet'); assert.equal(a.visible, false); assert.equal(b.visible, true);
  applyParkTier(world, 'high'); assert.equal(a.visible, true); assert.equal(b.visible, true);
  applyParkTier(null, 'high'); // no world: no throw
});

test('tiers: the chamfered steelwork is built for desktop-class devices only', async () => {
  const { parkLeanDevice, parkLeanBuild } = await import('../src/oceanpark_tier.js');
  for (const cls of ['phone', 'tablet']) assert.equal(parkLeanDevice({ cls }), true, cls);
  assert.equal(parkLeanDevice({ cls: 'desktop' }), false);
  assert.equal(parkLeanBuild(), false, 'plain Node (no window) builds the full geometry');
});

test('lagoon mirror: the reflection follows the visibility of the world meshes', async () => {
  const { lagoonMirror } = await import('../src/oceanpark_mirror.js');
  const world = new THREE.Group(), shown = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  world.add(shown, hidden); hidden.visible = false;
  const drawn = [];
  const renderer = { domElement: { width: 800 }, shadowMap: { enabled: true }, getRenderTarget: () => null, getClearAlpha: () => 1,
    getClearColor: (c) => c, setClearColor: () => {}, setRenderTarget: () => {}, clear: () => {}, render: (scene) => drawn.push(scene) };
  const game = { world, renderer, camera: new THREE.PerspectiveCamera(80, 16 / 9, 0.1, 1000),
    scene: { fog: { color: new THREE.Color(0.5, 0.6, 0.7), density: 0.001 } },
    lighting: { sunDir: new THREE.Vector3(0, 1, 0), sun: { color: new THREE.Color(1, 1, 1), intensity: 1 } } };
  const mirror = lagoonMirror(game);
  const seen = () => drawn.at(-1).children.filter((o) => o.isMesh).map((o) => o.visible);
  mirror.warm(256, []);
  assert.deepEqual(seen().sort(), [false, true], 'the hidden world mesh is not reflected');
  shown.visible = false; hidden.visible = true;
  mirror.warm(256, []);
  assert.deepEqual(seen().sort(), [false, true], 'and the reflection follows a later tier change');
  assert.equal(drawn.at(-1).children.filter((o) => o.isMesh && o.geometry === shown.geometry).length, 1, 'one proxy per world mesh');
  mirror.dispose();
});

test('effects: the benchmark override takes known numeric entries only', () => {
  assert.deepEqual(parseFxOverride('mirror:0,shafts:4'), { mirror: 0, shafts: 4 });
  assert.deepEqual(parseFxOverride('mirror:abc,unknown:3,shafts:,wind:-1,detail:0'), { detail: 0 });
  assert.deepEqual(parseFxOverride(''), {});
  assert.deepEqual(parseFxOverride(null), {});
});

test('noise: four channels, full range used, and the tile wraps without a seam', () => {
  const n = 64, px = noisePixels(n);
  assert.equal(px.length, n * n * 4);
  for (let ch = 0; ch < 4; ch++) {
    let lo = 255, hi = 0, jump = 0;
    for (let i = ch; i < px.length; i += 4) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); }
    assert.ok(hi - lo > 90, `channel ${ch} range ${lo}..${hi}`);
    if (ch === 2) continue; // speckle is white noise by design
    for (let y = 0; y < n; y++) jump += Math.abs(px[(y * n) * 4 + ch] - px[(y * n + n - 1) * 4 + ch]);
    let inner = 0;
    for (let y = 0; y < n; y++) inner += Math.abs(px[(y * n + 20) * 4 + ch] - px[(y * n + 21) * 4 + ch]);
    assert.ok(jump / n < Math.max(12, 3 * inner / n), `channel ${ch} seam ${jump / n} against ${inner / n}`);
  }
});

test('light: a low sun to the south-south-west, across both teams\' sight lines', () => {
  const S = [PARK_SUN.x, PARK_SUN.y, PARK_SUN.z];
  assert.ok(Math.abs(Math.hypot(...S) - 1) < 1e-6);
  const elev = Math.asin(S[1]) * 180 / Math.PI;
  assert.ok(elev > 15 && elev < 30, `elevation ${elev}`);
  assert.ok(S[2] > 0.8, 'the sun stands over the sea to the south');
  assert.ok(Math.abs(S[0]) < 0.35, 'neither team looks into it along the east-west promenade');
  assert.ok(PARK_LIGHT.fogD > 0 && PARK_LIGHT.fogD < 0.001);
});

test('planting: atlas regions stay inside the texture and every plant is placed once', () => {
  for (const k of ['frond', 'cluster', 'blade']) { const [u0, v0, u1, v1] = ATLAS[k]; assert.ok(u0 >= 0 && v0 >= 0 && u1 <= 1 && v1 <= 1 && u1 > u0 && v1 > v0, k); }
  const batch = new PlantingBatch(), group = new THREE.Group();
  for (let i = 0; i < 12; i++) batch.add(['palm', 'broad', 'shrub', 'hill'][i % 4], i * 7 - 40, 15, -20 + i, 1, i, [1, 1, 1]);
  assert.equal(batch.flush({ group }), 12);
  let placed = 0, tris = 0;
  for (const m of group.children) {
    placed += m.count; tris += m.count * m.geometry.index.count / 3;
    assert.ok(m.customDepthMaterial, 'cut-out shadows');
    for (const name of ['position', 'normal', 'uv', 'color', 'aLeaf']) assert.ok(m.geometry.getAttribute(name), name);
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count * 3; i++) assert.ok(Number.isFinite(p.array[i]));
  }
  assert.equal(placed, 12);
  assert.ok(tris < 12 * 1400, `triangles per plant stay modest (${tris / 12} average)`);
});

test('puddles: parkPuddle matches wet and dry spots without throwing', () => {
  assert.equal(typeof parkPuddle(-54, 10), 'boolean');
  assert.equal(parkPuddle(-54, 10), true, 'known plaza puddle spot is wet');
  assert.equal(parkPuddle(-60, 2), false, 'known dry terrace spot is dry');
});
