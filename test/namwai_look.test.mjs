// The Nam Wai look layer: cost switches per tier, vegetation that never collides, boards with generic words only.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { NW_FX, namwaiEffects } = await import('../src/namwai_fx.js');
const { createFlora } = await import('../src/namwai_flora.js');
const { DRESS } = await import('../src/namwai_dress.js');
const { WorldBuilder } = await import('../src/geo.js');
const { rng } = await import('../src/namwai_geo.js');

test('namwai: every quality tier has an effect setting and the cheaper tiers never cost more', () => {
  for (const tier of ['ultra', 'high', 'tablet', 'medium', 'low']) assert.ok(NW_FX[tier], tier);
  assert.ok(namwaiEffects('tablet').shaftSteps > 0, 'the tablet tier keeps the sun shafts');
  assert.ok(namwaiEffects('tablet').shaftSteps <= namwaiEffects('high').shaftSteps);
  assert.ok(namwaiEffects('medium').shaftSteps <= namwaiEffects('tablet').shaftSteps);
  assert.equal(namwaiEffects('low').shaftSteps, 0);
  assert.equal(namwaiEffects('nonsense').shaftSteps, 0, 'an unknown tier gets the cheapest setting');
});

test('namwai: vegetation adds geometry and no colliders, and records where trunks stand', () => {
  const b = new WorldBuilder(), f = createFlora(), rnd = rng(5);
  f.tree('banyan', 3, 1, -2, 7, 3.1, 6, 0.45);
  f.tree('broad', -8, 0, 4, 9, 2.4, 3, 0.15);
  f.bamboo(10, () => 0, 10, rnd);
  f.shrub(0, 0, 0, 0.6, rnd);
  f.grass(1, 0, 1, 0.3, 0.8, rnd);
  f.flush(b);
  assert.equal(b.colliders.length, 0);
  assert.deepEqual(f.rooted.map((t) => [t.x, t.z]), [[3, -2], [-8, 4]]);
  assert.ok(f.rooted.every((t, i) => t.y < [1, 0][i]), 'trunks start below the ground they stand on');
  let meshes = 0;
  b.build().traverse((o) => { if (o.isMesh) { meshes++; assert.ok(o.geometry.attributes.position.count > 0); } });
  assert.ok(meshes >= 5, 'bark, culm and the leaf kinds each make a mesh');
});

test('namwai: painted boards carry generic words only (no digits, no long names)', () => {
  assert.ok(DRESS.words.length >= DRESS.boards);
  for (const [zh, en] of DRESS.words) {
    assert.ok(!/\d/.test(zh + en), `${en}: no numbers`);
    assert.match(en, /^[A-Z ]{3,14}$/, `${en}: plain capitals`);
    assert.ok(zh.length >= 2 && zh.length <= 4, `${zh}: a short common noun`);
  }
});

test('a wall built round a window leaves the opening empty and covers the rest', async () => {
  const { wallRound } = await import('../src/namwai_house_walls.js');
  const boxes = [], fbox = (g, F, u0, u1, v0, v1, y0, y1) => boxes.push([u0, u1, y0, y1]);
  const F = { len: 6 }, hole = [2, 3.2, 1, 2.3];
  wallRound(fbox, null, F, 0, 3, [hole]);
  const area = boxes.reduce((a, [u0, u1, y0, y1]) => a + (u1 - u0) * (y1 - y0), 0);
  assert.ok(Math.abs(area - (6 * 3 - 1.2 * 1.3)) < 1e-9);
  for (const [u0, u1, y0, y1] of boxes) assert.ok(u1 <= hole[0] || u0 >= hole[1] || y1 <= hole[2] || y0 >= hole[3]);
  boxes.length = 0; wallRound(fbox, null, F, 0, 3, []);
  assert.deepEqual(boxes, [[0, 6, 0, 3]]);
});

test('namwai: the planar mirror is on only where the tier allows it and follows the ground under the camera', async () => {
  const { namwaiPlanar, namwaiMirrorHeight, NW_PLANE } = await import('../src/namwai_fx.js');
  assert.equal(namwaiPlanar('tablet'), true);
  assert.equal(namwaiPlanar('medium'), false);
  assert.equal(namwaiPlanar('low'), false);
  const game = { camera: { position: { x: 3, y: 4, z: 5 } }, physics: { groundY: (x, y, z) => x + z + 0.25 } };
  assert.equal(namwaiMirrorHeight(game), 8.25);
  assert.equal(NW_PLANE.value, 8.25);
});

test('namwai: each grass sort shows its own quarter of the texture, and clumps differ in height', () => {
  const b = new WorldBuilder(), f = createFlora(), rnd = rng(11);
  for (let sp = 0; sp < 4; sp++) f.grass(sp, 0, 0, 0.4, 0.6, rnd, 1, sp);
  f.flush(b);
  const geo = [...b.batches.values()].flat()[0];
  const uv = geo.attributes.uv.array, pos = geo.attributes.position.array, tops = new Set();
  const quarters = new Set();
  for (let i = 0; i < uv.length; i += 8) quarters.add(Math.floor(Math.min(uv[i], uv[i + 2]) * 4 + 1e-6));
  assert.deepEqual([...quarters].sort(), [0, 1, 2, 3]);
  for (let i = 1; i < pos.length; i += 3) if (pos[i] > 0.05) tops.add(pos[i].toFixed(3));
  assert.ok(tops.size > 4, 'cards of one clump are not all the same height');
});

test('namwai: tag provenance is reported apart from the generated look', async () => {
  const { lookOf, tagsOf, describeLook } = await import('../src/namwai_look.js');
  const plain = { osm: 7, area: 80, type: 'yes', tags: {} }, tagged = { osm: 8, area: 80, type: 'house', tags: { 'building:levels': '2', 'building:colour': 'pink' } };
  assert.equal(lookOf(plain).tagged, undefined, 'the game-side look carries no provenance');
  assert.equal(tagsOf(plain).inferred, true);
  const t = tagsOf(tagged);
  assert.equal(t.inferred, false);
  assert.ok(t.tagged.levels && t.tagged.colour && t.tagged.type && !t.tagged.height);
  assert.deepEqual(t.tagsUsed.sort(), ['building', 'building:colour', 'building:levels']);
  const d = describeLook(lookOf(tagged), tagged);
  assert.match(d.cls, /two-storey house, 2 storeys .*\(tagged\)/);
  assert.match(d.windows, /windows \(inferred\)/);
});

test('wooden tube faces agree with their outward normals before and after School flush', async () => {
  const { Vector3 } = await import('three');
  const { scFlora } = await import('../src/school_flora.js');
  const { NW_SUN } = await import('../src/namwai_sky.js');
  const village = createFlora(), school = scFlora();
  for (const f of [village, school.F]) {
    f.trunks(.22).put(0,1,5,1,0,0,3,0);
    f.cane(2,0,2,6,rng(14));
    f.tree('broad',0,0,-2,31,3,3,.2);
  }
  const collect = flora => {
    const wood = [];
    flora.flush({ add(m,geo) { if (!m.alphaTest) wood.push(geo); } });
    return wood;
  };
  const before = collect(village), after = collect(school);
  assert.equal(before.length,3); // limbs, far trunks and culms
  for (const [i,g] of before.entries()) {
    assert.deepEqual(after[i].index.array,g.index.array);
    const {position,normal}=g.attributes, a=new Vector3(), b=new Vector3(), c=new Vector3(), n=new Vector3();
    const sunH = new Vector3(NW_SUN.x, 0, NW_SUN.z).normalize();
    let sunny=0;
    for(let k=0;k<g.index.count;k+=3) {
      const ix=g.index.getX(k);
      a.fromBufferAttribute(position,ix);
      b.fromBufferAttribute(position,g.index.getX(k+1)).sub(a);
      c.fromBufferAttribute(position,g.index.getX(k+2)).sub(a);
      const face=b.cross(c).normalize();
      n.fromBufferAttribute(normal,ix);
      assert.ok(face.dot(n)>0,'front of tube faces outward');
      if(face.dot(sunH)>.8 && n.dot(NW_SUN)>0) sunny++;
    }
    assert.ok(sunny>0,'sun can light outward-facing wood');
  }
});

test('namwai: round 5 look table, tier wet/shaft/glare switches and non-namwai isolation', async () => {
  const { NW_LOOK } = await import('../src/namwai_sky.js');
  const { updateNamwaiAir, NW_VILLAGE, NW_WET } = await import('../src/namwai_fx.js');
  const { airU } = await import('../src/pier_air.js');
  const { wetU } = await import('../src/wet_ground.js');
  const { wetSurfaceU } = await import('../src/wet_surfaces.js');
  assert.ok(NW_LOOK.meter && NW_LOOK.meter.ref > 0, 'image-metered exposure configured');
  assert.ok(NW_LOOK.curve > 0 && NW_LOOK.toe > 1 && NW_LOOK.aoAmbient > 0 && NW_LOOK.glare > 0);
  assert.equal(NW_FX.tablet.wetTaps, 1);
  assert.equal(NW_FX.tablet.ripples, 0);
  assert.ok(NW_FX.high.wetTaps >= 3 && NW_FX.high.ripples === 1);
  const { Matrix4, Vector3 } = await import('three');
  await import('../src/school_fx.js');
  const fake = (mapKey, qualityLevel, weatherKey = 'clear') => ({
    mapKey, qualityLevel,
    camera: { position: { x: 0, y: 2, z: 0 } },
    lighting: { sun: { shadow: { map: { texture: {} }, matrix: new Matrix4() } }, sunDir: new Vector3(0, 1, 0) },
    weather: { key: weatherKey, p: { sun: 1 }, shelter: 0.25 },
  });
  updateNamwaiAir(fake('namwai', 'tablet', 'clear'));
  assert.equal(NW_VILLAGE.value, 1);
  assert.equal(NW_WET.value, 1);
  assert.equal(airU.pierShaft.value, 1);
  assert.equal(wetU.wetFx.value.x, 1);
  assert.equal(wetU.wetFx.value.y, 0);
  assert.equal(wetSurfaceU.wetSurface.value.y, 0);
  updateNamwaiAir(fake('namwai', 'tablet', 'rain'));
  assert.equal(NW_WET.value, 1);
  updateNamwaiAir(fake('namwai', 'tablet', 'fog'));
  assert.equal(NW_WET.value, 0.55);
  for (const dryKey of ['humid', 'dusk', 'night', 'snow']) {
    updateNamwaiAir(fake('namwai', 'tablet', dryKey));
    assert.equal(NW_WET.value, 0, dryKey + ' should keep Nam Wai dry');
  }
  updateNamwaiAir(fake('school', 'high', 'clear'));
  assert.equal(NW_VILLAGE.value, 0);
  assert.equal(NW_WET.value, 0);
  assert.equal(airU.pierShaft.value, 0);
  assert.equal(wetU.wetFx.value.x, 1);
  assert.equal(wetU.wetFx.value.y, 0);
  assert.equal(wetSurfaceU.wetSurface.value.y, 0);
});

test('namwai: bakeSite populates RGBA8 NW_FIELD with dip, mottle and static shade channels', async () => {
  const { bakeSite, NW_FIELD } = await import('../src/namwai_site.js');
  const house = { pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]] };
  const layout = {
    ground: { x0: -8, z0: -8, nx: 8, nz: 8, cell: 2, heightAt: () => 0 },
    houses: [house],
    routes: [{ width: 2, pts: [[-8, 3], [8, 3]] }],
  };
  const tops = new Map([[house, 7]]);
  const res = bakeSite(layout, tops);
  const tex = NW_FIELD.nwField.value;
  assert.ok(tex && tex.image);
  assert.equal(tex.image.width, res.W);
  assert.equal(tex.image.height, res.H);
  const d = tex.image.data;
  let minR = 255, maxR = 0, shadeHits = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] < minR) minR = d[i];
    if (d[i] > maxR) maxR = d[i];
    if (d[i + 3] > 0) shadeHits++;
  }
  assert.ok(maxR - minR > 20, 'wetness dip field varies across site');
  assert.ok(shadeHits > 0, 'static sun-shade mask marks house shadow');
});
