import test from 'node:test';
import assert from 'node:assert/strict';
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
console.warn = () => {};
const { MuzzleFlash } = await import('../src/viewmodel_fx.js');
const { FX } = await import('../src/fx.js');
const { TRACER } = await import('../src/config_gunfeel.js');
console.warn = warn;

const PHYS = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COL = new THREE.Color(1, 0.9, 0.7);

function mkGame(q = 'high') {
  const scene = new THREE.Scene();
  const game = { qualityLevel: q, scene, physics: PHYS, drawn: 0 };
  const fx = new FX(scene, {}, {}, PHYS, game);
  return { fx, game };
}

test('MuzzleFlash: 1-frame flash survives skipped renders and hides after one draw or 50 ms stall', () => {
  const game = { vmScene: new THREE.Scene(), S: { flash: null }, qualityLevel: 'high', drawn: 5 };
  const flash = new MuzzleFlash(game);
  flash.attach({ group: new THREE.Group(), muzzle: V(0, 0, 0) });

  // Probe from review: fire a 1-frame flash and step twice at 1/120 s with no intervening draw
  flash.fire('ar');
  flash.frames = 1;
  flash.update(1 / 120);
  assert.equal(flash.group.visible, true, 'still visible after shot-frame update before draw');
  flash.update(1 / 120);
  assert.equal(flash.group.visible, true, 'survives skipped render at 120 Hz update / 60 Hz draw');
  assert.ok(flash.light.intensity > 0, 'muzzle light also holds until drawn');

  // Render occurs -> next update sees drawn changed and retires the 1-frame flash
  game.drawn++;
  flash.update(1 / 120);
  assert.equal(flash.group.visible, false, 'expires after receiving its draw opportunity');

  // Stall guard: if no render occurs for 50 ms, flash and light expire anyway
  flash.fire('ar');
  flash.frames = 1;
  for (let i = 0; i < 6; i++) flash.update(0.011); // 5 post-shot updates * 11 ms = 55 ms > 50 ms
  assert.equal(flash.group.visible, false, 'stale flash expires after 50 ms without a draw');
  assert.equal(flash.light.intensity, 0, 'stale muzzle light expires after 50 ms');

  // 30 Hz cap: a 3-frame flash is drawn twice, not three times (about 50 ms)
  game.drawn = 10;
  flash.fire('shotgun');
  assert.equal(flash.frames, 3);
  flash.update(1 / 30); // shot frame (not yet drawn)
  assert.equal(flash.group.visible, true);
  assert.equal(flash.mat.opacity, 1);
  game.drawn++;
  flash.update(1 / 30);
  assert.equal(flash.group.visible, true);
  assert.ok(flash.mat.opacity < 1, 'burns out');
  game.drawn++;
  flash.update(1 / 30);
  assert.equal(flash.group.visible, false, '3-frame flash capped at 30 Hz');
});

test('Particles: short flash and sub-frame sprites survive 1:1, 2:1 and 4:1 update-to-draw ratios', () => {
  for (const ratio of [1, 2, 4]) {
    const dt = 1 / (60 * ratio);
    const { fx, game } = mkGame('high');
    game.drawn = 10;
    const pFlash = fx.particles.spawn({ pos: V(0, 1, 0), life: 0.2, size0: 0.2, color: COL, additive: true, frames: 1 });
    const pShort = fx.particles.spawn({ pos: V(0, 1, 0), life: 0.015, size0: 0.2, color: COL, additive: true });

    // Shot update + (ratio - 1) skipped renders
    for (let u = 0; u < ratio; u++) {
      fx.update(dt);
      assert.ok(pFlash.life > 0, `ratio ${ratio}:1 step ${u}: 1-frame particle survived`);
      assert.ok(pShort.life > 0, `ratio ${ratio}:1 step ${u}: short particle survived`);
    }
    assert.equal(fx.particles.live, 2, `ratio ${ratio}:1 both particles survive until draw`);

    // Draw happens, then next update retires both 1-frame / already-elapsed particles
    game.drawn++;
    if (ratio === 1) {
      // At 1:1 with dt=16.6ms: 1-frame flash expires after 1 draw; 15ms particle elapsed 16.6ms -> expires
      fx.update(dt);
      assert.equal(fx.particles.live, 0, '1:1 expires after 1 draw');
    } else {
      fx.update(dt);
      assert.equal(pFlash.life, 0, `ratio ${ratio}:1 1-frame particle retires after its draw`);
    }
  }

  // 50 ms absolute expiry without any draw
  const { fx } = mkGame('high');
  fx.particles.spawn({ pos: V(0, 1, 0), life: 0.2, size0: 0.2, color: COL, additive: true, frames: 1 });
  fx.particles.spawn({ pos: V(0, 1, 0), life: 0.015, size0: 0.2, color: COL, additive: true });
  for (let i = 0; i < 6; i++) fx.update(1 / 100); // 60 ms > 50 ms
  assert.equal(fx.particles.live, 0, 'short particles expire within 50 ms when no render occurs');
});

test('FlightStreaks: short tracers survive skipped renders until drawn and expire by 50 ms', () => {
  for (const ratio of [1, 2, 4]) {
    const dt = 1 / (60 * ratio);
    const { fx, game } = mkGame('high');
    game.drawn = 20;
    const slot = fx.tracer(V(0, 1, 0), V(0, 1, 2), TRACER.pelletWidth, TRACER.pelletLife);
    assert.ok(slot);

    for (let u = 0; u < ratio; u++) {
      fx.update(dt);
      assert.equal(fx.streaks.mesh.count, 1, `ratio ${ratio}:1 step ${u}: tracer visible before draw`);
    }

    // Draw happens; advance until past pelletLife (0.019 s)
    game.drawn++;
    let elapsed = (ratio - 1) * dt;
    while (elapsed <= TRACER.pelletLife + 1e-4) {
      fx.update(dt);
      elapsed += dt;
    }
    assert.equal(fx.streaks.mesh.count, 0, `ratio ${ratio}:1 tracer expires cleanly after draw and lifetime`);
  }

  // Absolute 50 ms expiry without any draw
  const { fx } = mkGame('high');
  fx.tracer(V(0, 1, 0), V(0, 1, 2), TRACER.width, TRACER.life);
  for (let i = 0; i < 6; i++) fx.update(0.01);
  assert.equal(fx.streaks.mesh.count, 0, 'unrendered tracer expires by 50 ms');
});

test('FX.lights: short world flash light holds until drawn and expires after 50 ms without draw', () => {
  const { fx, game } = mkGame('high');
  game.drawn = 7;
  fx.flash(V(0, 1, 0), 0xffc789, 10, 5, 1 / 60, true);
  fx.update(1 / 120);
  assert.equal(fx.lights[0].light.intensity, 10, 'holds peak on shot frame');
  fx.update(1 / 120);
  fx.update(1 / 120);
  assert.equal(fx.lights[0].light.intensity, 10, 'still at peak across skipped renders');
  game.drawn++;
  fx.update(1 / 120);
  assert.ok(fx.lights[0].light.intensity > 0 && fx.lights[0].light.intensity < 10, 'begins decaying once drawn');

  // 50 ms stall expiry
  fx.flash(V(0, 1, 0), 0xffc789, 10, 5, 1 / 60, true);
  for (let i = 0; i < 7; i++) fx.update(0.01);
  assert.equal(fx.lights[0].light.intensity, 0, 'expires after 50 ms stall');
});
