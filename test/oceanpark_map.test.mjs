// The Headland Park map's own logic: the terraced ground model built from the elevation data, the
// OpenStreetMap tag -> exterior mapping, the free-spot test, the canopy posts, the weather presets and the
// map definition. Pure modules, no WebGL.
import test from 'node:test';
import './helpers/map_harness.mjs'; // stubs the embedded assets and the DOM before the map modules load
import assert from 'node:assert/strict';
// (dynamic imports: the harness must have registered its asset stubs before the map modules load)
const { oceanparkGround, OP_BF, mergeRects, stairBoxes } = await import('../src/oceanpark_ground.js');
const { opBuildings, opLook } = await import('../src/oceanpark_appear.js');
const { opSpots } = await import('../src/oceanpark_spots.js');
const { edgePosts, cleanCW, addSolidPrism, shoelaceCW } = await import('../src/oceanpark_buildings.js');
const { FacadeBatch } = await import('../src/hk_facade.js');
const { OP_GI, OP_NAV, OP_GROUND: G, OP_APPEAR, OP_KIOSK_SIGNS } = await import('../src/oceanpark_config.js');
const { OP_META, OP_PLAY, OP_B, OP_IDS, OP_LOOKS } = await import('../assets/maps/hk_oceanpark/oceanpark_data.js');
const { OCEANPARK } = await import('../src/map_hk_oceanpark.js');
const { PRESETS } = await import('../src/weather_presets.js');
const { WEATHER } = await import('../src/config.js');
const { srgb } = await import('../src/hk_look.js');
await import('../src/oceanpark_weather.js');

const sq = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const LOOK = { type: 'yes', colour: null, material: '', roofShape: '', roofColour: null, roofMaterial: '', roofH: null, roofDir: null, year: null, levels: null, roofLevels: null, architecture: '', use: '', roofOrientation: '' };
const bld = (look = {}, flags = 0, h = 8) => ({ id: 1, h, min: 0, flags, pts: sq(0, 0, 20, 20), look: { ...LOOK, ...look } });
const P = OP_PLAY, g = oceanparkGround();

test('data: one compact play zone inside the mapped headland, and no names in the stored tags', () => {
  const w = P.maxX - P.minX, d = P.maxZ - P.minZ;
  assert.ok(Math.max(w, d) >= 220 && Math.max(w, d) <= 300, `play area ${w} x ${d} m`);
  assert.ok(OP_META.origin.lat > 22.22 && OP_META.origin.lat < 22.25 && OP_META.origin.lon > 114.15 && OP_META.origin.lon < 114.19, 'origin on the Ocean Park headland');
  assert.equal(OP_META.elev.cell, 30, 'SRTM 1 arc-second grid');
  assert.equal(OP_B.length, OP_IDS.length);
  for (const row of OP_LOOKS) assert.equal(row.length, 14);
  const stored = JSON.stringify(OP_META) + JSON.stringify(OP_LOOKS);
  for (const k of ['name', 'operator', 'brand', 'addr', 'phone', 'website']) assert.ok(!stored.includes(k), `no ${k} in the data`);
});

test('ground: terraces over the play rectangle, the station pad and the one walled yard', () => {
  assert.equal(g.nx, 18); assert.equal(g.nz, 10);
  let lo = Infinity, hi = -Infinity, closed = [];
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const q = j * g.nx + i, lv = g.level[q];
    lo = Math.min(lo, lv); hi = Math.max(hi, lv);
    if (g.closed[q]) closed.push([i, j]);
    if (i >= 14 && j >= 4 && j <= 8) assert.equal(lv, 3, `station pad cell ${i},${j}`);
  }
  assert.equal(lo, 0); assert.equal(hi, 11);
  assert.deepEqual(closed, [[5, 1]], 'only the yard no stair could reach is closed');
  assert.ok(Math.abs(g.lo - 108.9) < 0.05, `lowest sampled ground ${g.lo} m above the sea`);
  assert.ok(Math.abs(g.yOfElev(g.lo) - G.baseY) < 1e-9, 'the lowest terrace is y = baseY at the lowest sampled elevation');
  assert.ok(Math.abs(g.groundY(88, -16) - (G.baseY + 3 * G.step)) < 1e-6, 'the hall floor');
  assert.equal(g.inPlay(0, 0), true); assert.equal(g.inPlay(P.maxX + 1, 0), false);
});

test('ground: every stair joins two neighbouring levels, keeps riser <= 0.25 m and slope < 30 deg', () => {
  assert.ok(g.stairs.length >= 14, 'mapped steps plus the connectors');
  assert.equal(g.stairRects.length, g.stairs.length);
  assert.ok(G.riser <= 0.25 + 1e-9, `stair riser ${G.riser} m <= 0.25 m`);
  const deg = (Math.atan2(G.riser, G.tread) * 180) / Math.PI;
  assert.ok(deg < 30, `stair slope ${deg.toFixed(2)} deg < 30 deg`);
  for (const s of g.stairs) {
    assert.equal(s.n, Math.round(G.step / G.riser));
    assert.ok(Math.abs(s.yLo + G.step - (s.yLo + s.n * G.riser)) < 1e-9, 'risers sum cleanly to one level');
    const r = s.rect;
    assert.ok(r[0] >= P.minX && r[2] <= P.maxX && r[1] >= P.minZ && r[3] <= P.maxZ, `stair ${JSON.stringify(r)} inside the play area`);
    const b = stairBoxes(s);
    assert.equal(b.length, s.n);
    for (let t = 1; t < b.length; t++) {
      const a = b[t - 1], c = b[t];
      const gap = s.alongX ? (s.dir > 0 ? c.x0 - a.x1 : a.x0 - c.x1) : (s.dir > 0 ? c.z0 - a.z1 : a.z0 - c.z1);
      assert.ok(gap <= 0, 'neighbouring treads overlap');
      assert.ok(Math.abs(c.y1 - a.y1 - G.riser) < 1e-9, 'one riser per tread');
    }
  }
});

test('ground: mergeRects covers every cell of a level grid exactly once', () => {
  const k = Uint8Array.from([1, 1, 2, 2, 1, 1, 2, 2, 3, 3, 3, 3]);
  const rects = mergeRects(k, 4, 3), seen = new Uint8Array(12);
  for (const [i0, j0, i1, j1, v] of rects) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const q = j * 4 + i;
    assert.equal(seen[q], 0, 'cell covered twice'); assert.equal(k[q], v); seen[q] = 1;
  }
  assert.ok(seen.every((s) => s === 1));
});

test('appear: a tag decides the exterior; a building without one is marked style inferred', () => {
  let l = opLook(bld());
  assert.equal(l.inferred, true); assert.equal(l.tagged.colour, false); assert.equal(l.style, 'punched');
  assert.match(l.roof.why, /^inferred/);
  l = opLook(bld({ colour: 0x804020 }));
  assert.equal(l.inferred, false); assert.deepEqual(l.wall, srgb(0x804020));
  l = opLook(bld({ roofColour: 0x00ff00 }));
  assert.deepEqual(l.roof.colour, srgb(0x00ff00)); assert.equal(l.roof.why, 'roof:colour');
  l = opLook(bld({ material: 'glass' }, 0, 20));
  assert.equal(l.style, 'glass'); assert.equal(l.why, 'building:material=glass');
  l = opLook(bld({ roofShape: 'gabled' }));
  assert.ok(l.roof.h > 0, 'a pitched roof gets a height'); assert.match(l.roof.why, /clay tile/);
  l = opLook(bld({ type: 'roof' }, OP_BF.roof, 3.6));
  assert.equal(l.style, 'roof'); assert.match(l.roof.why, /sheet metal/);
  assert.deepEqual(opLook(bld()), opLook(bld()), 'the same building always gets the same exterior');
  const bs = opBuildings();
  assert.ok(bs.length > 20);
  for (const b of bs) {
    assert.ok(b.pts.length >= 3 && b.h > 0, `building ${b.osm}`);
    const k = opLook(b, 0);
    assert.equal(k.wall.length, 3); assert.ok(k.roof.h >= 0 && k.roof.h <= b.h);
    if (b.flags & OP_BF.animal) assert.equal(k.shutter, false, 'animal buildings are plain closed exteriors');
  }
});

test('spots: open terrace is free; buildings, water, stairs and the spawn rooms are not', () => {
  const S = opSpots();
  assert.equal(S.free(-89, 6, 0.5), false, 'inside the Blue spawn pavilion');
  assert.equal(S.free(55, 6, 0.5), false, 'inside the Red promenade shelter');
  assert.equal(S.free(52, 5, 0.5), false, 'on the south lip stair');
  assert.equal(S.free(88, -16, 0.5), false, 'inside the station hall');
  assert.equal(S.free(28, -28, 0.5), false, 'in the lagoon');
  assert.equal(S.free(-68, -77.5, 0.5), false, 'on the swing ride plinth');
  assert.equal(S.free(P.minX, 0, 1), false, 'the boundary is not free');
  let n = 0;
  for (let x = -100; x <= 100; x += 4) for (let z = -90; z <= 20; z += 4) if (S.free(x, z, 0.5)) n++;
  assert.ok(n > 200, 'open ground: ' + n);
  assert.equal(S.freeOutside(0, 60, 0.5), S.freeOutside(0, 60, 0.5));
});

test('canopy posts stand along the edges, corners included', () => {
  const p = edgePosts(sq(0, 0, 12, 12), 6);
  assert.equal(p.length, 8);
  for (const [x, z] of p) assert.ok(x === 0 || x === 12 || z === 0 || z === 12, 'on the outline');
  assert.equal(edgePosts([[0, 0], [9, 0], [0, 9]], 6).length, 6, 'a short edge still gets its two ends');
});

test('weather: the two presets are registered and keep the sea in view', () => {
  for (const k of ['seaside', 'golden']) {
    assert.ok(PRESETS[k], k); assert.ok(WEATHER.choices.includes(k)); assert.ok(WEATHER.rules[k].vis > 100);
    assert.ok(PRESETS[k].fog > 0 && PRESETS[k].fog < 0.001, 'haze, not fog');
    assert.equal(PRESETS[k].precip, null);
  }
  assert.equal(PRESETS.seaside.label, 'SEASIDE NOON');
});

test('map: team spawns, light volume and nav height fit the hillside', () => {
  const m = OCEANPARK;
  assert.equal(m.bounds, P); assert.equal(m.large, true);
  assert.ok(m.spawnsA.length >= 6 && m.spawnsA.length === m.spawnsB.length);
  assert.deepEqual(m.teamSpawns.A, m.spawnsA); assert.deepEqual(m.teamSpawns.B, m.spawnsB);
  for (const s of m.spawnsA) assert.ok(s[0] < 0 && s[1] === G.baseY + 4 * G.step, 'Blue on the west terrace');
  for (const s of m.spawnsB) assert.ok(s[0] > 0 && s[1] === G.baseY + 4 * G.step, 'Red on the east promenade');
  assert.ok(m.nav.maxH > g.topY + 2, 'nav reaches the top terrace');
  assert.equal(m.nav, OP_NAV); assert.equal(m.gi, OP_GI);
  assert.ok(OP_GI.maxLayers * OP_GI.probeCellY >= g.topY + 2, 'the light volume covers the top terrace');
  assert.ok(OP_APPEAR.postStep > 0);
});

test('buildings: addSolidPrism walls always wind outward regardless of input polygon winding', () => {
  for (const poly of [sq(0, 0, 10, 10), sq(0, 0, 10, 10).reverse()]) {
    const cw = cleanCW(poly);
    assert.ok(shoelaceCW(cw) > 0, 'cleanCW produces positive CW shoelace area in (+x, +z)');
    const batch = new FacadeBatch();
    addSolidPrism(batch, cw, 0, 8, [0.8, 0.8, 0.8], [2, 1, 3.2, 0], null, false);
    const geo = batch.build();
    const pos = geo.attributes.position, idx = geo.index;
    // Every triangle geometric cross-product normal must point AWAY from centroid (5, 4, 5)
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
      const mx = (ax + bx + cx) / 3 - 5, mz = (az + bz + cz) / 3 - 5;
      assert.ok(nx * mx + nz * mz > 0, `wall triangle ${t / 3} points outward`);
    }
  }
});

test('kiosk signs: generic bilingual menu boards contain no real park or brand names', () => {
  assert.ok(OP_KIOSK_SIGNS.length >= 4);
  const all = JSON.stringify(OP_KIOSK_SIGNS).toLowerCase();
  for (const bad of ['ocean park', 'disney', 'mcdonald', 'starbucks', 'coca', 'pepsi', 'panda', 'dolphin']) {
    assert.ok(!all.includes(bad), `no forbidden name ${bad}`);
  }
});

test('map: the compact duel zone keeps every cross pair 45-70 m apart, west against east', () => {
  const z = OCEANPARK.duelZone;
  assert.equal(z.spawnsA.length, OCEANPARK.spawnsA.length); assert.equal(z.spawnsB.length, OCEANPARK.spawnsB.length);
  for (const a of z.spawnsA) for (const b of z.spawnsB) {
    const d = Math.hypot(a[0] - b[0], a[2] - b[2]);
    assert.ok(d >= 45 && d <= 70, `duel spawns ${a} / ${b} are ${d.toFixed(1)} m apart`);
    assert.ok(b[0] > a[0], 'Blue starts west of Red (the spawn yaws face each other)');
  }
  for (const s of [...z.spawnsA, ...z.spawnsB]) assert.ok(g.inPlay(s[0], s[2]) && s[1] > G.baseY, `duel spawn ${s} on a terrace`);
  assert.equal(new Set(z.spawnsA.map(String)).size, z.spawnsA.length, 'distinct spawn points');
});

test('cover: a probe with a tall solid nearby needs nothing; open ground gets one object per gap', async () => {
  const { hasCover, coverGaps } = await import('../src/oceanpark_cover.js');
  const wall = { minX: 4, maxX: 5, minZ: 0, maxZ: 10, minY: 0, maxY: 2 };
  const glass = { ...wall, bulletPass: true };
  const low = { ...wall, maxY: 0.5 };
  assert.equal(hasCover([wall], 0, 0, 5), true, 'a wall 4 m away is cover');
  assert.equal(hasCover([glass], 0, 0, 5), false, 'see-through railings are not cover');
  assert.equal(hasCover([low], 0, 0, 5), false, 'a kerb is not cover');
  assert.equal(hasCover([wall], -10, 0, 5), false, 'too far away');
  const bounds = { minX: 0, maxX: 40, minZ: 0, maxZ: 40 }, free = () => true;
  const open = coverGaps([], bounds, () => 0, free, []);
  assert.equal(open.length, 16, 'one object per 10 m probe on open ground');
  for (const [x, z] of open) assert.ok(x >= 0 && x <= 40 && z >= 0 && z <= 40);
  assert.equal(coverGaps([], bounds, () => 0, free, [[20, 20, 100]]).length, 0, 'never near a spawn');
  const walled = coverGaps([{ minX: -1, maxX: 41, minZ: -1, maxZ: 41, minY: 0, maxY: 3 }], bounds, () => 0, free, []);
  assert.equal(walled.length, 0, 'covered ground stays clear');
});

// Walking distance along a nav polyline (horizontal). The centre is the nearest main-area node to the
// midpoint of the two wide-spawn centroids: that is the same centre the flow target measures.
function pathLen(nav, a, b) {
  const path = nav.findPath(a[0], a[1], a[2], b[0], b[1], b[2], 1e6);
  assert.ok(path, `path ${a} -> ${b}`);
  let d = 0;
  for (let i = 1; i < path.length; i++) d += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  return d;
}

test('flow: both teams reach the centre in under 90 m, within 10% of each other', async () => {
  const { loadMaps } = await import('./helpers/map_harness.mjs');
  const { build } = await loadMaps();
  const { map, nav } = build('oceanpark');
  const cent = (pts) => {
    const s = pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]);
    return s.map((v) => v / pts.length);
  };
  const A = cent(map.spawnsA), B = cent(map.spawnsB);
  const line = Math.hypot(A[0] - B[0], A[2] - B[2]);
  assert.ok(line > 136, `spawn line ${line.toFixed(1)} m stays above the lane-share floor`);
  const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
  const node = nav.nodeAt(mid[0], mid[1], mid[2], 6);
  assert.ok(node, 'a walkable node near the spawn midpoint');
  const centre = [node.x, node.h, node.z];
  const da = pathLen(nav, A, centre), db = pathLen(nav, B, centre);
  assert.ok(da < 90 && db < 90, `spawn to centre ${da.toFixed(1)} / ${db.toFixed(1)} m`);
  const gap = Math.abs(da - db) / Math.max(da, db);
  assert.ok(gap <= 0.1, `the two walks differ by ${(gap * 100).toFixed(1)}%`);
});
