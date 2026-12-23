// Unit tests for the HUD minimap: reveal timing, teammate LOS vs duel/solo gunfire-only,
// dead teammate cross window, rotation & North marker, edge clamping, footprint builder determinism,
// and non-overlap with every touch preset / top bar at 1180x820 and 844x390.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MINIMAP, MARKER, minimapSize, minimapRect, worldToRadar, clampToRadius,
  northMarkerPos, buildFootprint, createDrawState, drawMinimap,
} from '../src/hud_minimap_draw.js';
import {
  Minimap, isUnsuppressedWeapon, createTracker, stepTracker, buildMarkers,
} from '../src/hud_minimap.js';
import { touchLayout, rectsOverlap, rectInside } from '../src/touch_layout.js';
import { MOBILE } from '../src/config_touch.js';
import { order as TOUCH_PRESETS } from '../src/touch_profile.js';
import { loadMaps } from './helpers/map_harness.mjs';

test('touch minimap uses the resized viewport at match start without forcing layout', () => {
  const win = {
    get innerWidth() { assert.fail('unexpected layout read'); },
    get innerHeight() { assert.fail('unexpected layout read'); },
    devicePixelRatio: 2,
  };
  const game = { settings: {}, touchMode: true, input: {}, mode: 'tdm', state: 'live' };
  const map = Object.assign(Object.create(Minimap.prototype), {
    game, _win: win, _vis: true, canvas: {}, doc: { documentElement: { style: { setProperty() {} } } },
  });
  for (const [w, h] of [[1180, 820], [844, 390]]) {
    game.viewWidth = w;
    game.viewHeight = h;
    game.input.layout = touchLayout({ w, h }, { team: true });
    map.sync(true);
    assert.equal(map._vw, w);
    assert.equal(map._vh, h);
    assert.equal(map.canvas.width, Math.round(game.input.layout.hud.minimap.w * 2));
  }
});

const makeEnt = (o = {}) => ({
  body: { x: o.x || 0, y: o.y || 0, z: o.z || 0, vx: 0, vy: 0, vz: 0 },
  yaw: o.yaw || 0,
  alive: o.alive !== false,
  life: o.life ?? 1,
  recoil: o.recoil || 0,
  shotT: o.shotT ?? -9,
  current: o.current || 'ar',
  remote: !!o.remote,
  flameT: o.flameT || 0,
  arcT: o.arcT || 0,
  remoteFx: o.remoteFx || 0,
});

function makeGame({ mode = 'tdm', me, others = [], los = () => false, weatherRange = Infinity } = {}) {
  const player = makeEnt(me || {});
  const local = { id: 1, team: mode === 'tdm' ? (me?.team ?? 0) : -1, kind: 'local', ent: player };
  const list = [local, ...others];
  return {
    mode,
    player,
    roster: {
      list,
      local,
      localId: local.id,
      me: local.id,
      get: (id) => list.find((c) => c.id === id) || null,
    },
    physics: { los },
    weather: { range: weatherRange },
  };
}

function collectMarkers(tr, game, now) {
  const ds = createDrawState();
  buildMarkers(tr, game, ds, now);
  return ds.markers.slice(0, ds.markerCount).map((m) => ({ ...m }));
}

test('rotation maths and North marker match RIVALS yaw convention (-Z north, +X east)', () => {
  const scale = 2, out = { x: 0, y: 0 }, nOut = { x: 0, y: 0 };

  // yaw = 0: facing North (-z), East (+x) is right
  worldToRadar(0, -10, 0, 0, 0, scale, out);
  assert.ok(Math.abs(out.x) < 1e-9 && Math.abs(out.y + 20) < 1e-9, 'ahead is UP');
  worldToRadar(10, 0, 0, 0, 0, scale, out);
  assert.ok(Math.abs(out.x - 20) < 1e-9 && Math.abs(out.y) < 1e-9, 'east is RIGHT');
  northMarkerPos(0, 50, nOut);
  assert.ok(Math.abs(nOut.x) < 1e-9 && Math.abs(nOut.y + 50) < 1e-9, 'North at 12 oclock');

  // yaw = -pi/2: facing East (+x), South (+z) is right, North (-z) is LEFT
  worldToRadar(10, 0, 0, 0, -Math.PI / 2, scale, out);
  assert.ok(Math.abs(out.x) < 1e-9 && Math.abs(out.y + 20) < 1e-9, 'east ahead is UP');
  worldToRadar(0, 10, 0, 0, -Math.PI / 2, scale, out);
  assert.ok(Math.abs(out.x - 20) < 1e-9 && Math.abs(out.y) < 1e-9, 'south is RIGHT');
  northMarkerPos(-Math.PI / 2, 50, nOut);
  assert.ok(Math.abs(nOut.x + 50) < 1e-9 && Math.abs(nOut.y) < 1e-9, 'North at 9 oclock');

  // yaw = +pi/2: facing West (-x), North (-z) is RIGHT
  worldToRadar(-10, 0, 0, 0, Math.PI / 2, scale, out);
  assert.ok(Math.abs(out.x) < 1e-9 && Math.abs(out.y + 20) < 1e-9, 'west ahead is UP');
  northMarkerPos(Math.PI / 2, 50, nOut);
  assert.ok(Math.abs(nOut.x - 50) < 1e-9 && Math.abs(nOut.y) < 1e-9, 'North at 3 oclock');

  // yaw = pi: facing South (+z), North is BOTTOM
  northMarkerPos(Math.PI, 50, nOut);
  assert.ok(Math.abs(nOut.x) < 1e-9 && Math.abs(nOut.y - 50) < 1e-9, 'North at 6 oclock');

  // Arbitrary rotation preserves radial distance
  worldToRadar(13, -7, 2, 5, 1.234, 1.5, out);
  const expected = Math.hypot(11, -12) * 1.5;
  assert.ok(Math.abs(Math.hypot(out.x, out.y) - expected) < 1e-9);
});

test('edge clamp keeps inside markers untouched and pins far markers onto maxR preserving angle', () => {
  const out = { x: 0, y: 0, clamped: false };

  clampToRadius(0, 0, 50, out);
  assert.deepEqual(out, { x: 0, y: 0, clamped: false });

  clampToRadius(15, -20, 50, out);
  assert.equal(out.clamped, false);
  assert.equal(out.x, 15);
  assert.equal(out.y, -20);

  clampToRadius(60, 80, 50, out);
  assert.equal(out.clamped, true);
  assert.ok(Math.abs(Math.hypot(out.x, out.y) - 50) < 1e-9);
  assert.ok(Math.abs(out.x - 30) < 1e-9 && Math.abs(out.y - 40) < 1e-9);
});

test('reveal timing: unsuppressed gunfire within 60 m reveals for 2.0 s; suppressed and >60 m stay hidden', () => {
  assert.equal(isUnsuppressedWeapon('ar'), true);
  assert.equal(isUnsuppressedWeapon('sniper'), true);
  assert.equal(isUnsuppressedWeapon('m4a1'), true);
  assert.equal(isUnsuppressedWeapon('knife'), false);
  assert.equal(isUnsuppressedWeapon('crossbow'), false);
  assert.equal(isUnsuppressedWeapon('sticky'), false);
  assert.equal(isUnsuppressedWeapon('custom_sup', { custom_sup: { suppressed: true, noise: 60 } }), false);

  const tr = createTracker();
  const enemy = makeEnt({ x: 30, z: 0, current: 'ar' });
  const farEnemy = makeEnt({ x: 65, z: 0, current: 'ar' });
  const silentEnemy = makeEnt({ x: 10, z: 0, current: 'crossbow' });
  const game = makeGame({
    mode: 'tdm',
    me: { x: 0, z: 0, team: 0 },
    others: [
      { id: 10, team: 1, kind: 'bot', ent: enemy },
      { id: 11, team: 1, kind: 'bot', ent: farEnemy },
      { id: 12, team: 1, kind: 'bot', ent: silentEnemy },
    ],
  });

  // Baseline frame: nobody fired -> zero enemies revealed
  stepTracker(tr, game, 1.0);
  assert.equal(collectMarkers(tr, game, 1.0).length, 0);

  // All three fire at t = 2.0
  enemy.recoil = 1; farEnemy.recoil = 1; silentEnemy.recoil = 1;
  stepTracker(tr, game, 2.0);
  let m = collectMarkers(tr, game, 2.0);
  assert.equal(m.length, 1, 'only the unsuppressed enemy inside 60 m is revealed');
  assert.equal(m[0].kind, MARKER.enemy);
  assert.equal(m[0].x, 30);

  // Still revealed at t = 3.99, expired at t = 4.00
  enemy.recoil = 0; farEnemy.recoil = 0; silentEnemy.recoil = 0;
  stepTracker(tr, game, 3.99);
  assert.equal(collectMarkers(tr, game, 3.99).length, 1);
  stepTracker(tr, game, 4.0);
  assert.equal(collectMarkers(tr, game, 4.0).length, 0, 'reveal expires after 2.0 s');

  // Death immediately clears an active gunfire reveal
  enemy.recoil = 1;
  stepTracker(tr, game, 5.0);
  assert.equal(collectMarkers(tr, game, 5.0).length, 1);
  enemy.alive = false;
  stepTracker(tr, game, 5.1);
  assert.equal(collectMarkers(tr, game, 5.1).length, 0);
});

test('teammate LOS reveals in team mode only; duel/solo is gunfire-only; dead teammates show cross for 3 s', () => {
  const tr = createTracker();
  const mate = makeEnt({ x: 0, z: -10, yaw: 0 }); // facing North (-z)
  const foeAhead = makeEnt({ x: 0, z: -30 });
  const foeBehind = makeEnt({ x: 0, z: 10 });
  let wallBlocked = false;

  const game = makeGame({
    mode: 'tdm',
    me: { x: 0, z: 0, team: 0 },
    others: [
      { id: 2, team: 0, kind: 'bot', ent: mate },
      { id: 10, team: 1, kind: 'bot', ent: foeAhead },
      { id: 11, team: 1, kind: 'bot', ent: foeBehind },
    ],
    los: () => !wallBlocked,
  });

  stepTracker(tr, game, 1.0);
  let markers = collectMarkers(tr, game, 1.0);
  assert.equal(markers.filter((m) => m.kind === MARKER.mate).length, 1);
  const foes = markers.filter((m) => m.kind === MARKER.enemy);
  assert.equal(foes.length, 1, 'only foe inside teammate forward cone with LOS is revealed');
  assert.equal(foes[0].z, -30);

  // Blocked by wall -> hidden immediately
  wallBlocked = true;
  assert.equal(collectMarkers(tr, game, 1.1).filter((m) => m.kind === MARKER.enemy).length, 0);
  wallBlocked = false;

  // Teammate dies at t = 2.0 -> dead cross shown for 3 s, LOS reveal gone
  mate.alive = false;
  stepTracker(tr, game, 2.0);
  markers = collectMarkers(tr, game, 2.0);
  assert.equal(markers.filter((m) => m.kind === MARKER.enemy).length, 0);
  assert.equal(markers.filter((m) => m.kind === MARKER.deadMate).length, 1);
  assert.equal(collectMarkers(tr, game, 4.95).filter((m) => m.kind === MARKER.deadMate).length, 1);
  assert.equal(collectMarkers(tr, game, 5.0).filter((m) => m.kind === MARKER.deadMate).length, 0);

  // Duel / solo mode: gunfire only (no LOS reveal even with unobstructed sight)
  const duelTr = createTracker();
  const duelFoe = makeEnt({ x: 0, z: -20, current: 'ar' });
  const duelGame = makeGame({
    mode: 'duel',
    me: { x: 0, z: 0 },
    others: [{ id: 100, team: -1, kind: 'bot', ent: duelFoe }],
    los: () => true,
  });
  stepTracker(duelTr, duelGame, 1.0);
  assert.equal(collectMarkers(duelTr, duelGame, 1.0).length, 0, 'duel hides unfired enemy despite LOS');
  duelFoe.recoil = 1;
  stepTracker(duelTr, duelGame, 1.2);
  assert.equal(collectMarkers(duelTr, duelGame, 1.2).length, 1, 'duel reveals enemy on gunfire');
});

test('footprint builder filters height > 1.2 m, simplifies overlaps, and is deterministic under permutation', async () => {
  const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
  const colliders = [
    { minX: -40, maxX: 40, minY: -8, maxY: 0, minZ: -40, maxZ: 40 },              // deep floor: ignored
    { minX: -5, maxX: 5, minY: 0, maxY: 0.9, minZ: -5, maxZ: 5 },                 // low barrier <= 1.2 m: ignored
    { minX: -20, maxX: 20, minY: 0, maxY: 10, minZ: -20, maxZ: -19.5, bulletPass: true }, // invisible boundary: ignored
    { minX: 2, maxX: 6, minY: 0, maxY: 3, minZ: 2, maxZ: 6 },                     // tall wall A
    { minX: 6, maxX: 10, minY: 0, maxY: 4, minZ: 2, maxZ: 6 },                    // adjacent tall wall B (merges with A)
    { minX: 3, maxX: 5, minY: 0, maxY: 2.5, minZ: 3, maxZ: 5 },                   // overlapping inner box (simplified away)
    { minX: -12, maxX: -8, minY: 0, maxY: 2.2, minZ: -10, maxZ: -6 },             // second separate structure
  ];
  const a = buildFootprint(colliders, bounds);
  const b = buildFootprint([...colliders].reverse(), bounds);
  const c = buildFootprint([colliders[5], colliders[2], colliders[6], colliders[0], colliders[4], colliders[1], colliders[3]], bounds);

  assert.deepEqual(a, b, 'reversed collider list gives identical footprint');
  assert.deepEqual(a, c, 'permuted collider list gives identical footprint');
  assert.equal(a.rects.length, 2, 'adjacent and overlapping boxes merge into 2 clean rects');

  // Verify determinism on real maps (pier & namwai)
  const { build } = await loadMaps();
  for (const key of ['pier', 'namwai']) {
    const { map, physics } = build(key);
    const f1 = buildFootprint(physics.solids, map.bounds);
    const f2 = buildFootprint([...physics.solids].reverse(), map.bounds);
    assert.deepEqual(f1, f2, `${key}: footprint must be deterministic`);
    assert.ok(f1.rects.length > 5 && f1.rects.length < physics.solids.length, `${key}: simplified rect count (${f1.rects.length})`);
  }
});

test('no overlap with touch buttons, HUD blocks, or score bars for every preset at 1180x820 and 844x390', () => {
  const sizes = [
    { name: 'tablet 1180x820', w: 1180, h: 820, safe: { bottom: 20 }, wantSize: 132,
      bar: { x: 227, w: 726, bottom: 74 }, tbar: { x: 385.9, w: 408.3, bottom: 99.1 } },
    { name: 'phone 844x390 plain', w: 844, h: 390, safe: {}, wantSize: 104,
      bar: { x: 134.5, w: 575.1, bottom: 68 }, tbar: { x: 228.3, w: 387.5, bottom: 87.5 } },
    { name: 'phone 844x390 notch', w: 844, h: 390, safe: { left: 47, right: 47, bottom: 21 }, wantSize: 104,
      bar: { x: 134.5, w: 575.1, bottom: 68 }, tbar: { x: 228.3, w: 387.5, bottom: 87.5 } },
  ];
  const allActions = { leanL: true, leanR: true, zoomIn: true, zoomOut: true, breath: true, optic: true };
  const barBox = (b) => ({ x: b.x, y: 0, w: b.w, h: b.bottom });

  for (const s of sizes) {
    assert.equal(minimapSize(s.w, s.h), s.wantSize, s.name);
    for (const preset of TOUCH_PRESETS) {
      for (const mirror of [false, true]) {
        for (const extra of ['phone', 'on', 'off']) {
          for (const team of [false, true]) {
            for (const actions of [undefined, allActions]) {
              const topBar = team ? s.tbar : s.bar;
              const profile = { ...MOBILE.prefs, preset, mirror, extra, layout: {} };
              const lay = touchLayout(s, { team, topBar, actions, profile });
              const mm = lay.hud.minimap;
              const tag = `${s.name} preset=${preset} mirror=${mirror} extra=${extra} team=${team} all=${!!actions}`;

              assert.equal(mm.w, s.wantSize, `${tag} width`);
              assert.equal(mm.h, s.wantSize, `${tag} height`);
              assert.ok(rectInside(mm, lay.bounds), `${tag} inside safe bounds: ${JSON.stringify(mm)}`);
              assert.equal(rectsOverlap(mm, barBox(topBar)), false, `${tag} overlaps topBar`);
              assert.equal(rectsOverlap(mm, lay.hud.health), false, `${tag} overlaps health`);
              assert.equal(rectsOverlap(mm, lay.hud.ammo), false, `${tag} overlaps ammo`);
              for (const [id, r] of Object.entries(lay.rects)) {
                assert.equal(rectsOverlap(mm, r), false, `${tag} overlaps touch button ${id}: ${JSON.stringify(mm)} vs ${JSON.stringify(r)}`);
              }
            }
          }
        }
      }
    }
  }
});

test('drawMinimap runs cleanly with mock 2D context and reuses marker pool without reallocating', () => {
  const calls = [];
  let strokes = 0;
  const ctx = {
    setTransform() {}, clearRect() {}, save() {}, restore() {},
    beginPath() {}, closePath() {}, arc() {}, moveTo() {}, lineTo() {},
    fill() {}, stroke() { strokes++; }, fillRect() {}, translate() {}, rotate() {},
    drawImage() { calls.push('drawImage'); },
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, lineCap: '', lineJoin: '',
  };
  const ds = createDrawState();
  const ref0 = ds.markers[0];
  ds.px = 5; ds.pz = -3; ds.yaw = 0.5;
  ds.markerCount = 3;
  ds.markers[0] = Object.assign(ds.markers[0], { kind: MARKER.deadMate, x: 10, z: 0, team: 0, age: 1.0 });
  ds.markers[1] = Object.assign(ds.markers[1], { kind: MARKER.mate, x: 20, z: -15, yaw: 1.2, team: 0, age: 0 });
  ds.markers[2] = Object.assign(ds.markers[2], { kind: MARKER.enemy, x: -80, z: 40, team: 1, age: 0.1 });

  drawMinimap(ctx, 132, 2, { canvas: {}, minX: -32, minZ: -22, ppm: 3, w: 192, h: 132 }, ds, false);
  assert.equal(ds.markers[0], ref0, 'marker pool objects are reused');
  assert.ok(calls.includes('drawImage'), 'static layer drawn via single cropped drawImage');
  assert.ok(strokes >= 8, 'rim, markers, self arrow and vector North glyph drawn');
});
