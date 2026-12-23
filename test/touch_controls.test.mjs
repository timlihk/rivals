import test from 'node:test';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { wireCost } from '../edge/src/wire.js';

import assert from 'node:assert/strict';
import { MOBILE as M } from '../src/config_touch.js';
import { readProfile, effectivePreset, isDoubleTap, placeButton } from '../src/touch_profile.js';
import { gyroStep } from '../src/touch_gyro.js';
import { assistWeight, dwell } from '../src/touch_assist.js';
import { touchLayout, rectInside, rectsOverlap } from '../src/touch_layout.js';

test('invalid saved preferences recover to Standard and bounds are finite', () => {
  const p = readProfile({
    getItem: () => JSON.stringify({ preset: 'root', extra: 'phone', fireGain: 999, layout: { fire: { x: 'x' } } }),
  });
  assert.equal(p.preset, 'standard');
  assert.equal(p.fireGain, 3);
  assert.deepEqual(p.layout, {});
  assert.equal(effectivePreset('assisted', 'standard'), 'standard');
  assert.equal(effectivePreset('pro', 'assisted'), 'pro');
  assert.equal(effectivePreset('assisted', 'unknown'), 'pro');
});
test('dwell follows one enemy and weapon, interrupted dwell never fires', () => {
  const s = {};
  for (let i = 0; i < 4; i++) assert.equal(dwell(s, 1, 'ar', 0.05, 0.16), false);
  assert.ok(dwell(s, 1, 'ar', 0.05, 0.16));
  for (const [id, w] of [
    [2, 'ar'],
    [2, 'mp7'],
    [0, 'mp7'],
    [2, 'mp7'],
  ])
    assert.equal(dwell(s, id, w, 0.05, 0.16), false);
  for (const w of ['sniper', 'm82', 'gl', 'homing', 'drone', 'knife']) assert.equal(M.auto[w], undefined);
});
test('assist falls with range, speed and shooter instability', () => {
  const w = assistWeight('medium', 8, 1, false);
  for (const v of [
    assistWeight('low', 8, 1, false),
    assistWeight('medium', 20, 1, false),
    assistWeight('medium', 8, 4, false),
    assistWeight('medium', 8, 1, true),
  ])
    assert.ok(v > 0 && v < w);
  assert.equal(assistWeight('off', 0, 0, false), 0);
  assert.equal(assistWeight('medium', 100, 0, false), 0);
});
test('rate traces integrate without drift in both landscape orientations', () => {
  for (const angle of [90, -90]) {
    let x = 0,
      y = 0;
    const result = {};
    for (const rate of [0, 10, 20, 10, 0, -10, -20, -10, 0]) {
      gyroStep(rate, rate / 2, angle, 0.02, 1, result);
      x += result.x;
      y += result.y;
      if (rate) assert.equal(Math.sign(result.x), -Math.sign(angle * rate));
    }
    assert.ok(Math.abs(x) + Math.abs(y) < 1e-8);
    gyroStep(null, Infinity, angle, 0.02, 1, result);
    assert.equal(Math.abs(result.x) + Math.abs(result.y), 0);
  }
});
test('a double tap must be close in time and space', () => {
  const t = { x: 50, y: 25, t: 5 };
  assert.ok(isDoubleTap(t, 55, 30, 125));
  assert.equal(isDoubleTap(t, 55, 30, 600), false);
  assert.equal(isDoubleTap(t, 150, 30, 20), false);
});
for (const [w, h, inset] of [
  [844, 390, 47],
  [667, 375, 0],
  [932, 430, 59],
  [1180, 820, 0],
])
  test('safe, mirrored and edited controls at ' + w, () => {
    for (const mirror of [false, true]) {
      const l = touchLayout(
        { w, h, safe: { left: inset, right: inset, bottom: 21 } },
        { profile: { ...M.prefs, layout: {}, mirror } }
      );
      assert.equal(!!l.rects.extraFire, h < 500);
      for (const r of Object.values(l.rects)) {
        assert.ok(rectInside(r, l.bounds));
        assert.ok(!rectsOverlap(r, { x: w / 2 - 28, y: h / 2 - 28, w: 56, h: 56 }));
      }
      assert.ok(rectInside(placeButton(l.rects.fire, l.bounds, { x: 20, y: -9, scale: 25 }, mirror), l.bounds));
    }
  });

import { Vector3 } from 'three';
import { attachAssist } from '../src/touch_assist.js';
function arena() {
  const p = { ...M.prefs, preset: 'assisted' },
    ar = {
      current: 'ar',
      ads: 0,
      states: { ar: { ammo: 30 } },
      update() {
        this.onStep?.();
      },
      _cone(d, s, o) {
        return o.copy(d);
      },
      tryFire() {
        this.count = (this.count || 0) + 1;
        return true;
      },
    };
  const player = {
    yaw: 0,
    pitch: 0,
    body: { onGround: true },
    eyePos: (v) => v.set(0, 1, 0),
    aimDir: (v) => v.set(0, 0, -1),
    alive: true,
  };
  const i = { touchPointer: true, touchOn: true, hit: () => false, btn: [], btnPressed: [] };
  const target = { id: 2, ent: { body: { vx: 0, vz: 0 }, alive: true, chest: (v) => v.set(0, 1, -9) } };
  const g = {
    arsenal: ar,
    ballistics: { _take: () => ({}), _hit: (b, h) => h.zone },
    myId: 1,
    fx: { particles: { normal: { n: 0, parts: [] } } },
    time: 0,
    state: 'live',
    physics: { raycast: () => false },
    roster: { list: [target], hostile: () => true, rayHit: () => ({ c: target, t: 9, zone: 'body' }) },
  };
  attachAssist(g, i, p, { local: () => p.preset });
  const step = () => ar.update(0.04, i, player, true);
  return { g, p, i, player, target, ar, step };
}
test('only uninterrupted hip-fire on a visible hostile body fires automatically', () => {
  globalThis.document = { hidden: false };
  for (const block of [
    (a) => (a.g.physics.raycast = () => true),
    (a) => (a.g.roster.hostile = () => false),
    (a) => (a.g.roster.rayHit = () => null),
    (a) => (a.g.fx.particles.normal = { parts: [{ tile: 1, x: 0, y: 1, z: -3, size0: 2, size1: 4 }], n: 1 }),
    (a) => (a.i.adsOn = true),
    (a) => (a.ar.ads = 0.4),
    (a) => (a.ar.states.ar.reloading = true),
    (a) => (a.i._fireLock = true),
    (a) => (a.player.vaulter = { active: true }),
    (a) => (a.player.stunT = 0.1),
    (a) => (a.g.paused = true),
    (a) => (a.g.state = 'menu'),
    (a) => (a.i.touchPointer = false),
    (a) => (a.p.preset = 'pro'),
    (a) => (a.p.preset = 'standard'),
    (a) => (a.target.ent.chest = (v) => v.set(0, 1, -22)),
    (a) => (a.g.roster.rayHit = () => ({ c: a.target, t: 9, zone: 'head' })),
  ]) {
    const a = arena();
    for (let n = 0; n < 3; n++) a.step();
    assert.equal(a.ar.count, undefined);
    block(a);
    for (let n = 0; n < 8; n++) a.step();
    assert.equal(a.ar.count, undefined);
  }
  const a = arena();
  for (let n = 0; n < 6; n++) a.step();
  assert.ok(a.ar.count);
  const before = a.ar.count;
  a.target.ent.alive = false;
  a.step();
  assert.equal(a.ar.count, before);
  assert.equal(a.g.ballistics._hit({ touchAssisted: true }, { c: a.target, zone: 'head' }, 0, 0), 'body');
  assert.equal(a.g.ballistics._hit({ touchAssisted: false }, { c: a.target, zone: 'head' }, 0, 0), 'head');
  delete globalThis.document;
});

test('a single validated body ray supplies slowdown, limited magnetism and movement-gated pull', () => {
  globalThis.document = { hidden: false };
  const a = arena(),
    dir = new Vector3(0, 0, -1),
    out = new Vector3();
  a.p.preset = 'standard';
  a.target.ent.chest = (v) => v.set(0.255, 1, -9);
  let casts = 0,
    occlusionTests = 0;
  a.g.roster.rayHit = () => {
    casts++;
    return { c: a.target, t: 9, zone: 'body' };
  };
  a.g.physics.raycast = () => {
    occlusionTests++;
    return false;
  };
  a.ar.onStep = () => a.ar._cone(dir, 0, out);
  a.step();
  assert.equal(casts, 1);
  assert.equal(occlusionTests, 1);
  assert.ok(a.i.touchSlow < 1);
  assert.ok(out.x > 0 && out.x < 0.009);
  assert.equal(a.player.yaw, 0);
  a.ar.ads = 1;
  a.step();
  assert.equal(out.x, 0);
  a.ar.ads = 0;
  a.p.preset = 'assisted';
  a.step();
  assert.equal(a.player.yaw, 0);
  a.i.moveX = 0.4;
  a.target.ent.chest = (v) => v.set(0.29, 1, -9);
  a.step();
  assert.ok(a.player.yaw < 0 && Math.abs(a.player.yaw) <= M.assist.pull * 0.04);
  a.p.preset = 'pro';
  const previous = casts;
  a.step();
  assert.equal(casts, previous);
  assert.equal(a.i.touchSlow, 1);
  assert.equal(out.x, 0);
  delete globalThis.document;
});

test('a foreground forearm does not interrupt a dwell aimed at the torso', () => {
  globalThis.document = { hidden: false };
  const a = arena();
  a.g.roster.rayHit = () => ({ c: a.target, t: 8.8, zone: 'limb' });
  for (let n = 0; n < 10; n++) a.step();
  assert.ok(a.ar.count);
  delete globalThis.document;
});


test('reacquiring after recoil requires a fresh visible hit and never carries to another enemy', () => {
  globalThis.document = { hidden: false };
  try {
    const a = arena();
    const advance = () => { a.g.time += 0.04; a.step(); };
    for (let n = 0; n < 4; n++) advance();
    assert.ok(a.ar.count > 0);
    const before = a.ar.count;
    a.g.physics.raycast = () => true;
    advance();
    assert.equal(a.ar.count, before);
    a.g.physics.raycast = () => false;
    advance();
    assert.equal(a.ar.count, before);
    advance(); advance();
    assert.ok(a.ar.count > before);
    const confirmed = a.ar.count;
    a.target.id = 3;
    advance(); advance(); advance();
    assert.equal(a.ar.count, confirmed);
  } finally {
    delete globalThis.document;
  }
});

test('touch announcements use the relay sender and only the current host can include a cap', () => {
  const members = [{ id: 1 }, { id: 2 }];
  const wire = { t: 'touchPreset', preset: 'standard', ts: 1 };
  const allowed = (d, from, host = 1) => senderOk(cleanMsg(d), from, null, host, 'duel', members);
  assert.deepEqual(cleanMsg({ ...wire, id: 2 }), wire);
  assert.ok(allowed(wire, 2));
  assert.ok(!allowed(wire, 3));
  assert.ok(!allowed(wire, '2'));
  const capped = { ...wire, cap: 'pro' };
  assert.ok(allowed(capped, 1));
  assert.ok(!allowed(capped, 2));
  assert.ok(!allowed(capped, 1, 2));
  for (const value of [null, false, 2, {}, 'PRO', 'x'.repeat(80)]) {
    assert.equal(cleanMsg({ ...wire, preset: value }), null);
    assert.equal(cleanMsg({ ...wire, cap: value }), null);
  }
  assert.equal(cleanMsg({ ...wire, cap: 'mouse' }), null);
});

test('edge relay admits individual and batched touch announcements at normal cost', () => {
  const d = { t: 'touchPreset', preset: 'standard', cap: 'assisted', ts: 100 };
  for (const msg of [d, { t: 'b', m: [d, { t: 'ver', v: 'test', ts: 100 }] }]) {
    const frame = { t: 'relay', d: msg };
    assert.equal(wireCost(frame, JSON.stringify(frame).length, 8), msg.m?.length || 1);
  }
});

function multiArena(enemies, opts = {}) {
  const p = { ...M.prefs, preset: opts.preset || 'standard' };
  const ar = {
    current: 'ar',
    ads: 0,
    states: { ar: { ammo: 30 } },
    update() { this.onStep?.(); },
    _cone(d, s, o) { return o.copy(d); },
    tryFire() { this.count = (this.count || 0) + 1; return true; },
  };
  const player = {
    yaw: 0,
    pitch: 0,
    body: { onGround: true },
    eyePos: (v) => v.set(0, 1, 0),
    aimDir: (v) => v.set(0, 0, -1),
    alive: true,
  };
  const i = { touchPointer: true, touchOn: true, hit: () => false, btn: [], btnPressed: [] };
  const g = {
    arsenal: ar,
    ballistics: { _take: () => ({}), _hit: (b, h) => h.zone },
    myId: 1,
    fx: { particles: { normal: { n: 0, parts: [] } } },
    time: 0,
    state: 'live',
    physics: { raycast: opts.raycast || (() => false) },
    destruct: opts.destruct || null,
    roster: {
      list: enemies,
      hostile: () => true,
      rayHit: opts.rayHit || ((_myId, ox, oy, oz, dx, dy, dz) => {
        let best = null, bestT = Infinity;
        for (const e of enemies) {
          if (!e.ent.alive) continue;
          const pos = new Vector3();
          e.ent.chest(pos);
          const vx = pos.x - ox, vy = pos.y - oy, vz = pos.z - oz;
          const t = vx * dx + vy * dy + vz * dz;
          if (t <= 0 || t >= bestT) continue;
          const lat = Math.hypot(vx - dx * t, vz - dz * t);
          if (lat <= 0.24 && Math.abs(vy - dy * t) <= 0.45) {
            bestT = t;
            best = { c: e, t, zone: 'body' };
          }
        }
        return best;
      }),
    },
  };
  attachAssist(g, i, p, { local: () => p.preset });
  const step = () => { g.time += 0.04; ar.update(0.04, i, player, true); };
  return { g, p, i, player, ar, step };
}

test('touch assist falls back to next visible hostile in error order across wall, glass, and smoke', () => {
  globalThis.document = { hidden: false };
  try {
    const mkEnemy = (id, x, z) => ({
      id,
      ent: { body: { vx: 0, vz: 0 }, alive: true, chest: (v) => v.set(x, 1, z) },
    });

    // (a) Wall blocks best-angle enemy (x=-0.21, error=0, ray dx=0), second enemy (x=0.255, error=0.005<=magnet*weight, ray dx=0.005) is visible (standard: slowdown + magnetism)
    {
      const hidden = mkEnemy(2, -0.21, -9);
      const visible = mkEnemy(3, 0.255, -9);
      const out = new Vector3(), dir = new Vector3(0, 0, -1);
      const a = multiArena([hidden, visible], {
        preset: 'standard',
        raycast: (_ox, _oy, _oz, dx) => dx < 0.002,
      });
      a.ar.onStep = () => a.ar._cone(dir, 0, out);
      a.step();
      assert.ok(a.i.touchSlow < 1, 'wall occlusion falls back to visible enemy for slowdown');
      assert.ok(out.x > 0, 'wall occlusion falls back to visible enemy for magnetism');
    }

    // (b) Glass blocks best-angle enemy (x=-0.21), second enemy (x=0.45) is visible (assisted: pull),
    //     and hip auto-fire engages on a visible enemy when the closer-error enemy behind it is blocked
    {
      const hidden = mkEnemy(2, -0.21, -9);
      const visible = mkEnemy(3, 0.45, -9);
      const a = multiArena([hidden, visible], {
        preset: 'assisted',
        destruct: { firstPane: (_ox, _oy, _oz, dx) => (dx < 0.015 ? { pane: true } : null) },
      });
      a.i.moveX = 0.5;
      a.step();
      assert.ok(a.i.touchSlow < 1, 'glass occlusion falls back to visible enemy');
      assert.ok(a.player.yaw < 0, 'pull steers toward visible enemy at +x');

      const hiddenBack = mkEnemy(2, 0.0, -12);
      const visibleFront = mkEnemy(3, 0.22, -9);
      const b = multiArena([hiddenBack, visibleFront], {
        preset: 'assisted',
        destruct: { firstPane: (_ox, _oy, _oz, _dx, _dy, _dz, maxT) => (maxT > 10 ? { pane: true } : null) },
      });
      for (let n = 0; n < 6; n++) b.step();
      assert.ok(b.ar.count > 0, 'assisted hip-fire engages on visible fallback enemy');
    }

    // (c) Smoke blocks best-angle enemy, third enemy is closer in error than fourth; picks first visible
    {
      const hidden = mkEnemy(2, 0.0, -9);
      const visibleCloser = mkEnemy(3, 0.44, -9);
      const visibleFarther = mkEnemy(4, -0.65, -9);
      const a = multiArena([visibleFarther, hidden, visibleCloser], { preset: 'assisted' });
      a.g.fx.particles.normal = {
        n: 1,
        parts: [{ tile: M.assist.smokeTile, x: 0, y: 1, z: -4, size0: 0.2, size1: 0.2 }],
      };
      a.i.moveX = 0.5;
      a.step();
      assert.ok(a.i.touchSlow < 1);
      assert.ok(a.player.yaw < 0, 'picks visibleCloser (+x => negative yaw) before visibleFarther (-x)');
    }
  } finally {
    delete globalThis.document;
  }
});

test('touch assist output is identical when the best-angle hostile is visible', () => {
  globalThis.document = { hidden: false };
  try {
    const mkEnemy = (id, x, z) => ({
      id,
      ent: { body: { vx: 0, vz: 0 }, alive: true, chest: (v) => v.set(x, 1, z) },
    });
    for (const preset of ['standard', 'assisted']) {
      const runCase = (withExtra) => {
        const best = mkEnemy(2, 0.22, -9);
        const extra = mkEnemy(3, -0.55, -9);
        const enemies = withExtra ? [extra, best] : [best];
        let rayHits = 0, raycasts = 0;
        const a = multiArena(enemies, {
          preset,
          raycast: () => { raycasts++; return false; },
        });
        const origRayHit = a.g.roster.rayHit;
        a.g.roster.rayHit = (...args) => { rayHits++; return origRayHit(...args); };
        const dir = new Vector3(0, 0, -1), out = new Vector3();
        a.ar.onStep = () => a.ar._cone(dir, 0, out);
        a.i.moveX = 0.4;
        const slows = [], yaws = [], pitches = [], counts = [];
        for (let n = 0; n < 6; n++) {
          a.step();
          slows.push(a.i.touchSlow);
          yaws.push(a.player.yaw);
          pitches.push(a.player.pitch);
          counts.push(a.ar.count || 0);
        }
        return { slows, yaws, pitches, counts, outX: out.x, outY: out.y, outZ: out.z, rayHits, raycasts };
      };
      const solo = runCase(false);
      const multi = runCase(true);
      assert.deepEqual(multi, solo, `${preset} result must be identical when best candidate is visible`);
      assert.equal(multi.rayHits, 6, 'single rayHit per frame when best candidate is visible');
      assert.equal(multi.raycasts, 6, 'single raycast per frame when best candidate is visible');
    }
  } finally {
    delete globalThis.document;
  }
});
