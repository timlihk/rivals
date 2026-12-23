// Every pooled effect of the FX and destruction areas must be sized for the 'tablet' tier, never handed the
// pool of the tier above it (the design notes §5, src/config_fx_tablet.js). The tablet tier is an iPad-class device:
// it shades ~2 MPix with the post chain, so a pool that silently falls through to medium or high is exactly
// the fill rate it cannot afford.
//
// Two kinds of check, because a defect here can take either form:
//  1. the real systems are built and moved through every tier, and each pool's size is measured from the
//     module that owns it; tablet must be <= medium for all of them;
//  2. the fx/destruct sources are scanned for the fall-up pattern (`table[q] || table.high`) that caused
//     the original bug: a tier with no entry in a table must go through config_fx_tablet.js instead.
import { WORLD_FLASH } from '../src/muzzle_light.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => (ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:')
    ? { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default ' + JSON.stringify(''), shortCircuit: true }
    : next(url, ctx)),
});
const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const warn = console.warn;
console.warn = () => {}; // three.js complains about the inert textures
const { FX } = await import('../src/fx.js');
const { DxVisuals } = await import('../src/destruct_fx.js');
const { QUALITY_ORDER } = await import('../src/config_render.js');
const { FX_TABLET, tierValue, tierCap } = await import('../src/config_fx_tablet.js');
const { PARTICLES, CASINGS, DECALS, IMPACT_SCALE } = await import('../src/config_gunfeel.js');
const { DESTRUCT } = await import('../src/config_world.js');
const { WEATHER } = await import('../src/config.js');
console.warn = warn;

const PHYS = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };

function mkFx(q) {
  const scene = new THREE.Scene();
  return new FX(scene, {}, {}, PHYS, { qualityLevel: q, scene, physics: PHYS });
}

test('world and AO see the same preset lights while AO excludes effects geometry', async () => {
  const { ScaledGTAOPass } = await import('../src/render_passes.js');
  const fx = mkFx('tablet');
  const ao = new ScaledGTAOPass(fx.scene, new THREE.PerspectiveCamera(), 64, 32, 0.5);
  function lights(root) {
    const list = [];
    root.traverseVisible(o => { if (o.isLight) list.push(o); });
    return list;
  }
  for (const q of QUALITY_ORDER) {
    fx.setQuality(q);
    const active = fx.lights.slice(0, fx.lightCount).map(slot => slot.light);
    assert.deepEqual(lights(fx.scene), active);
    assert.deepEqual(lights(fx.group), []);
    ao.overrideVisibility();
    assert.equal(fx.group.visible, false);
    assert.deepEqual(lights(fx.scene), active);
    ao.restoreVisibility();
    assert.ok(fx.group.visible);
  }
});
function mkDx(q) {
  const scene = new THREE.Scene();
  const dx = new DxVisuals({ scene, M: {}, qualityLevel: q, physics: PHYS });
  dx.onMap(2, 10); // 2 panes, 10 breakable props: the rubble pool is nProps * rubblePerProp
  return dx;
}

// Glass shards thrown by one 1.2 x 1.4 m pane: the count the module really spawns, which is its debris
// tier and its debris budget multiplied out (src/destruct_fx.js shards()).
function shardsPerPane(dx) {
  const thrown = [];
  dx.game.fx = { maxDebris: 220, debris: [], addDebris: () => thrown.push(1) };
  dx.shards({ x: 0, y: 1.6, z: 0 }, 'x', 1.2, 1.4, null, 12345);
  dx.game.fx = null;
  return thrown.length;
}

// One row per pool. Every value is read from the module that owns the pool, at the tier the row is asked
// for, so a module that stops consulting config_fx_tablet.js fails here.
function poolRows() {
  const fx = mkFx('high'), dx = mkDx('medium');
  const fakeDebris = { maxDebris: fx.maxDebris, debris: [] };
  const rows = {
    'particles, smoke/dust (live)': (q) => { fx.setQuality(q); return fx.particles.normal.limit; },
    'particles, additive (live)': (q) => { fx.setQuality(q); return fx.particles.add.limit; },
    'spent cases': (q) => { fx.setQuality(q); return fx.casings.cap; },
    'bullet holes per material': (q) => { fx.setQuality(q); return fx.holes.cap; },
    'flying debris budget': (q) => { dx.game.qualityLevel = q; return dx._available(fakeDebris); },
    'glass shards per pane': (q) => { dx.game.qualityLevel = q; return shardsPerPane(dx); },
    tracers: () => fx.tracers.length,
    'scorch decals': () => fx.decals.length,
    'crack stars': () => dx.cracks.instanceMatrix.count,
    'rubble per prop': () => Math.round(dx.rubble.instanceMatrix.count / 10),
    'impact recipe scale': (q) => tierValue(IMPACT_SCALE.quality, q, FX_TABLET.impactScale, false),
    'barrel-heat wisps / s': (q) => { fx.setQuality(q); fx.shots.setQuality(q); return fx.shots.wispRate; },
    'atmosphere multiplier': (q) => tierValue(WEATHER.quality, q, FX_TABLET.atmos, false),
  };
  const table = {};
  for (const [name, size] of Object.entries(rows)) table[name] = QUALITY_ORDER.map(size);
  return table;
}

test('tablet never gets a pool bigger than medium, in any pooled system of the fx/destruct areas', () => {
  const t = poolRows(), ti = QUALITY_ORDER.indexOf('tablet'), mi = QUALITY_ORDER.indexOf('medium'), li = QUALITY_ORDER.indexOf('low');
  const lines = [];
  for (const [name, values] of Object.entries(t)) {
    lines.push(`${name.padEnd(32)} ${values.map((v) => String(v).padStart(6)).join('')}   (${QUALITY_ORDER.join(' / ')})`);
    for (const v of values) assert.ok(Number.isFinite(v) && v >= 0, `${name}: ${v} is not a size`);
    assert.ok(values[ti] <= values[mi], `${name}: tablet ${values[ti]} is bigger than medium ${values[mi]}\n${lines.join('\n')}`);
    assert.ok(values[ti] >= values[li], `${name}: tablet ${values[ti]} is below low ${values[li]} — the tablet is not the weakest tier\n${lines.join('\n')}`);
  }
  assert.equal(Object.keys(t).length, 13, 'every pool of the audit is listed');
});

test('the resolvers give the tablet a tier between low and medium even with no tablet key in a table', () => {
  // The original defect: a config table with no 'tablet' entry handed the tablet the high (or medium)
  // value. Strip the key and the resolver must still land at or below medium.
  const tables = [
    ['PARTICLES.cap', { ...PARTICLES.cap }, FX_TABLET.particles, true],
    ['CASINGS.pool', { ...CASINGS.pool }, FX_TABLET.casings, true],
    ['DECALS.cap', { ...DECALS.cap }, FX_TABLET.decals, true],
    ['DESTRUCT.flyingLimit', { ...DESTRUCT.flyingLimit }, FX_TABLET.debris.flyingLimit, true],
    ['DESTRUCT.debrisTier', { ...DESTRUCT.debrisTier }, FX_TABLET.debris.tier, false],
    ['IMPACT_SCALE.quality', { ...IMPACT_SCALE.quality }, FX_TABLET.impactScale, false],
    ['FX_TABLET.wisps', { ...FX_TABLET.wisps }, undefined, false],
    ['WEATHER.quality', { ...WEATHER.quality }, FX_TABLET.atmos, false],
  ];
  const f = (v, round) => (round ? tierCap : tierValue);
  for (const [name, table, proposal, round] of tables) {
    const resolve = f(table, round);
    const medium = resolve({}, table, 'medium', proposal);
    if (name !== 'FX_TABLET.wisps') assert.ok(resolve({}, table, 'tablet', proposal) <= medium, `${name}: tablet with its key intact`);
    delete table.tablet;
    const tablet = resolve({}, table, 'tablet', proposal);
    assert.ok(tablet <= medium, `${name}: without a tablet key the tablet resolved to ${tablet}, above medium ${medium}`);
    assert.ok(tablet <= resolve({}, table, 'medium', proposal), `${name}: and still not above medium`);
  }
});

test('no fx or destruct module sizes a pool with a bare tier lookup that falls up to high/medium', () => {
  // `table[q] || table.high` is the bug: an unknown or new tier silently buys the more expensive pool.
  const files = ['fx.js', 'fx_casings.js', 'fx_decals.js', 'fx_particles.js', 'fx_shot.js', 'fx_heavy.js',
    'impact_fx.js', 'impact_material.js', 'destruct.js', 'destruct_fx.js', 'destruct_vehicle.js',
    'vehicle_dx.js', 'weather_atmos.js', 'weather.js'];
  const FALL_UP = /\[\s*(?:q|name|this\.q|[a-zA-Z.]*qualityLevel)\s*\][^\n]*\|\|/;
  const bad = [];
  for (const f of files) {
    const src = readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
    src.split('\n').forEach((line, i) => {
      if (line.trim().startsWith('//')) return;
      if (FALL_UP.test(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(bad, [], 'these pools fall up a tier instead of going through src/config_fx_tablet.js');
});

test('every fx/destruct module that sizes a pool imports the tier rule it needs', () => {
  const wired = { 'fx.js': 'tierCap', 'fx_casings.js': 'tierCap', 'fx_decals.js': 'tierCap', 'fx_shot.js': 'tierValue',
    'impact_fx.js': 'tierValue', 'destruct_fx.js': 'tierCap', 'weather_atmos.js': 'tierValue', 'weather.js': 'tierValue' };
  for (const [f, fn] of Object.entries(wired)) {
    const src = readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
    assert.match(src, new RegExp(`import \\{[^}]*\\b${fn}\\b[^}]*\\} from '\\./config_fx_tablet\\.js'`), `${f} must import ${fn}`);
  }
});

test('local shots keep their world lamp during impacts and nearby remote fire', () => {
  const fx = mkFx('ultra');
  fx.game.camera = new THREE.PerspectiveCamera();
  const muzzle = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, -1);
  const shot = { weapon: 'ar', muzzle, dir, id: 1, firstPerson: true };
  fx.shot(shot);
  const [local, other, last] = fx.lights;
  const position = local.light.position.clone();
  assert.equal(local.light.distance, WORLD_FLASH.range);
  shot.firstPerson = false;
  muzzle.x = 26;
  fx.shot(shot);
  assert.equal(other.life, 0);
  muzzle.x = 25;
  fx.shot(shot);
  assert.ok(other.life > 0);
  fx.flash(muzzle, 0xffffff, 100, 10, 0.2);
  assert.ok(last.life > 0);
  assert.deepEqual(local.light.position, position);
  fx.setQuality('tablet');
  fx.shot(shot);
  assert.equal(other.life, 0);
  assert.equal(last.light.visible, false);
  fx.flash(muzzle, 0xffffff, 100, 10, 0.2);
  assert.ok(other.life > 0);
  fx.setQuality('ultra');
  assert.ok(last.light.visible);
  assert.equal(last.light.intensity, 0);
});

test('the same contact on two tiers leaves the same mark while local debris counts differ', () => {
  const a=mkFx('high'), b=mkFx('tablet'), point=new THREE.Vector3(.46,1,.3);
  const dir={dx:.98,dy:0,dz:-.199,kind:'ar',energy:1,speed:850,owner:2,tracked:true};
  a.impact(point,0,0,1,'metal',false,null,dir);
  b.impact(point,0,0,1,'metal',false,null,dir);
  const matrix=fx=>{const m=new THREE.Matrix4(); fx.holes.sets.metal.mesh.getMatrixAt(0,m); return m;};
  assert.deepEqual(matrix(a),matrix(b));
  assert.ok(a.particles.add.n>b.particles.add.n);
  for(let i=0;i<500;i++) b.update(1/60);
  assert.deepEqual(matrix(a),matrix(b));
  assert.ok(b.holes.sets.metal.mesh.visible);
});

test('successive exposure segments of a round refresh one pooled streak', () => {
  const fx=mkFx('tablet'), owner={}, p=new THREE.Vector3(), end=new THREE.Vector3(1,0,0);
  const first=fx.tracer(p,end,.009,.022,null,owner);
  for(let i=0;i<8;i++) {
    p.x=end.x; end.x+=1;
    assert.equal(fx.tracer(p,end,.009,.022,null,owner,first),first);
  }
  fx.update(.033);
  assert.equal(fx.streaks.mesh.count,1);
  fx.update(.033);
  assert.equal(fx.streaks.mesh.count,0);
});
