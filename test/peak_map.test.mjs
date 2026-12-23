// The Peak Pass 2 invariants: 224x160 m (35,840 m2) footprint, 0..28 m vertical span across 8 elevations,
// stair riser/slope limits, zero one-way trap pockets in main nav, vault-proof cliff/gorge/boundary containment,
// spawn LOS / no whole-spawn coverage, zero corporate/brand names, Hold points, and look/fx.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { loadMaps } = await import('./helpers/map_harness.mjs');
const { PEAK_BOUNDS, PEAK_STAIR, PEAK_SIGNS } = await import('../src/peak_config.js');
const { PEAK_SUN, PEAK_LOOK, PEAK_FX } = await import('../src/peak_fx.js');
const { teamSpawnSet } = await import('../src/maps.js');
const { placePoints, navPathLen } = await import('../src/dom_points.js');
const { VAULT } = await import('../src/move_vault.js');

const { MAPS, build } = await loadMaps();
const built = build('peak');

test('peak: footprint >= 220x160 m and covers all 8 play elevations (0..28 m) in main nav', () => {
  const { nav, map } = built;
  const w = map.bounds.maxX - map.bounds.minX, d = map.bounds.maxZ - map.bounds.minZ;
  assert.ok(w >= 220 && d >= 160, `expected >= 220x160, got ${w}x${d}`);
  assert.equal(w * d, 35840);
  const heights = [0, 4, 8, 12, 16, 18, 20, 24, 28];
  for (const targetY of heights) {
    const count = nav.mainList.filter((id) => Math.abs(nav.nodeH[id] - targetY) < 0.25).length;
    assert.ok(count >= 40, `expected >= 40 main nav nodes at y=${targetY}, got ${count}`);
  }
});

test('peak: every stair riser <= 0.25 m and slope < 30 deg', () => {
  const { physics } = built;
  assert.ok(PEAK_STAIR.riser <= 0.25);
  const deg = (Math.atan2(PEAK_STAIR.riser, PEAK_STAIR.tread) * 180) / Math.PI;
  assert.ok(deg < 30, `slope ${deg.toFixed(2)} deg`);
  assert.ok(physics.flights.length >= 20, `expected >= 20 stair flights, got ${physics.flights.length}`);
  for (const f of physics.flights) {
    assert.ok(f.rise <= 0.25 + 1e-6);
    assert.ok((Math.atan2(f.rise, f.going) * 180) / Math.PI < 30);
  }
});

test('peak: zero one-way trap pockets reachable from main', () => {
  const { nav } = built;
  let traps = 0;
  for (let i = 0; i < nav.count; i++) {
    if (nav.fromMain[i] && !nav.toMain[i]) traps++;
  }
  assert.equal(traps, 0, `found ${traps} trap nodes reachable from main with no path back`);
});

test('peak: cliff drop, viaduct edge, tram gorge and perimeter are vault/mantle-proof', () => {
  const { physics } = built;
  const maxEscapeH = 16.0 + VAULT.mantleMax;
  for (let x = -100; x <= 100; x += 6) {
    const zRim = x >= -16 && x <= 16 ? -71.95 : -59.95;
    for (const y of [16.5, maxEscapeH, 20.0]) {
      assert.equal(physics.boxFree(x, y, zRim, 0.1, 0.2), false, `cliff guard missing at (${x}, ${y}, ${zRim})`);
    }
  }
  for (let x = 48.5; x <= 61.5; x += 3) {
    for (const y of [16.5, maxEscapeH, 20.0]) {
      assert.equal(physics.boxFree(x, y, -26.0, 0.1, 0.2), false, `tram gorge guard missing at (${x}, ${y}, -26)`);
    }
  }
  assert.ok(PEAK_BOUNDS.minX === -112 && PEAK_BOUNDS.maxX === 112);
});

test('peak: no single vantage point can see a whole team spawn area', () => {
  const { map, physics } = built;
  const vantages = [
    [-38, 28 + 1.6, -6], [-32, 28 + 1.6, 0], [-44, 24 + 1.6, -16],
    [36, 24 + 1.6, -14], [36, 24 + 1.6, 4], [0, 20 + 1.6, 7.5],
    [-16, 20 + 1.6, 7.5], [16, 20 + 1.6, 7.5],
    [0, 18 + 1.6, -64], [0, 16 + 1.6, -7], [-14, 16 + 1.6, -7], [14, 16 + 1.6, -7],
  ];
  for (const [vx, vy, vz] of vantages) {
    for (const [label, spawns] of [['Blue', map.spawnsA], ['Red', map.spawnsB]]) {
      const seen = spawns.filter(([sx, sy, sz]) => physics.los(vx, vy, vz, sx, sy + 1.6, sz)).length;
      assert.ok(seen < spawns.length * 0.65, `vantage (${vx},${vy},${vz}) sees ${seen}/${spawns.length} ${label} spawns`);
    }
  }
});

test('peak: no brand, company, animal or Galleria names in signs or metadata', () => {
  const text = (JSON.stringify(PEAK_SIGNS) + ' ' + MAPS.peak.name + ' ' + MAPS.peak.desc).toLowerCase();
  for (const banned of ['galleria', 'disney', 'starbucks', 'mcdonald', 'bubba', 'pacific coffee', 'mtr', 'kmb']) {
    assert.ok(!text.includes(banned), `forbidden word ${banned}`);
  }
});

test('peak: Hold mode produces three fair points and look/fx presets match tiers', () => {
  const { map, physics, nav } = built;
  const r = placePoints({
    bounds: map.bounds,
    spawns: { A: teamSpawnSet(map, 0).points, B: teamSpawnSet(map, 1).points },
    colliders: physics.solids,
    nodeAt: (x, y, z, c) => nav.nodeAt(x, y, z, c),
    pathLen: navPathLen(nav),
  });
  assert.equal(r.ok, true);
  assert.equal(r.points.length, 3);
  const el = Math.asin(PEAK_SUN.y) * 180 / Math.PI;
  assert.ok(el > 25 && el < 40, `mid-afternoon sun elevation (raised from 15.8 in the peak5 look pass so the plaza is sunlit) ${el.toFixed(1)}`);
  assert.ok(PEAK_LOOK.fogDensity > 0 && PEAK_FX.tablet.shaftSteps <= PEAK_FX.high.shaftSteps);
  assert.equal(PEAK_FX.low.shaftSteps, 0);
  assert.equal(PEAK_FX.tablet.planar, false);
});

test('peak: every duelZone spawn is collision-free and on main nav', () => {
  const { map, physics, nav } = built;
  for (const [side, pts] of [['duelZone.spawnsA', map.duelZone.spawnsA], ['duelZone.spawnsB', map.duelZone.spawnsB]]) {
    pts.forEach((s, i) => {
      assert.equal(physics.boxFree(s[0], s[1], s[2], 0.34, 1.8), true, `${side}[${i}] (${s}) blocked`);
      const n = nav.nodeAt(s[0], s[1], s[2], 2);
      assert.ok(n && nav.main[n.id], `${side}[${i}] (${s}) not on main nav`);
    });
  }
});
