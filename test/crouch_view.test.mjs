// The first-person crouch eye (src/crouch_view.js). The camera, the first-person weapon and the shot origin share
// one eye height (Player.eyeY); its crouch part eases with zero speed at both ends over the time the old eye took.
// The crouch hit volume, crouchT (head, chest), the network bit and the remote pose keep the release timing.
// That timing is the legacy movement profile's (Standard played it until 2026-12-13), so the file runs under it;
// the natural profile's 300 / 250 ms crouch is in move_item11_crouch_lean.test.mjs, and the last group below
// checks that picture and shot stay together on the default (natural) Standard profile too.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLAYER, AI, damp, lerp } from '../src/config.js';
import { Physics } from '../src/physics.js';
import { Player } from '../src/player.js';
import { createCrouchEase, crouchEaseStep, crouchEaseAt } from '../src/crouch_view.js';
import { stairFlight } from '../src/stair_motion.js';
import { remoteSlide } from '../src/bot_slide.js';
import { stateFx } from '../src/net_special.js';
import { useLegacyStandardProfile, useDefaultStandardProfile } from './helpers/standard_profile.mjs';

useLegacyStandardProfile();

const SPAN = PLAYER.eye - PLAYER.crouchEye; // 0.62 m
const OLD_RATE = 14; // the release crouch lambda (src/player.js crouchT)
const MM = 0.001;
const GAP = 0.04; // picture to shot, m
const ACCEL = 60; // m/s^2: a bound on the eye's acceleration (the release first frame needs ~460)
const floor = { minX: -80, maxX: 80, minY: -3, maxY: 0, minZ: -30, maxZ: 30 };
const settings = { fov: 80, sens: 1, autoLean: false };
const point = () => ({ set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });

function world(solids) {
  return {
    physics: new Physics(solids), time: 0, state: 'live', myId: 1,
    noise() {}, onPlayerHurt() {}, onPlayerDeath() {},
    audio: { step() {}, land() {}, jump() {}, hurt() {} },
  };
}
function camera() {
  return {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    fov: 80, updateProjectionMatrix() {},
  };
}
function pad(keys, hits) {
  return { keys, down: (k) => keys.has(k), hit: (k) => !!hits?.has(k), mdx: 0, mdy: 0, btn: [] };
}
function spawn(solids, x, y, z, yaw = -Math.PI / 2) {
  const p = new Player(world(solids));
  p.reset(x, y, z, yaw);
  return { p, cam: camera() };
}

// One frame. py: the picture; shot: eyePos; release: the shot origin the release computed (crouchT eye).
function frame(p, cam, dt, input) {
  p.game.time += dt;
  p.update(dt, input, settings);
  p.applyCamera(cam, settings, p.game.time);
  const b = p.body, x = b.x + p.leanX, z = b.z + p.leanZ;
  const bob = (1 - p.ads) * Math.sin(p.bobPhase * 2) * 0.03 * p.bobAmt;
  const py = cam.position.y, shot = p.eyePos(point()).y;
  return {
    py, shot, bob, gap: py - shot, core: py - bob + p.landDip * (1 - p.ads) - shot,
    release: p._clearEye(x, b.y + p.poseEyeY() + p.stepLag, z),
    eye: p.eyeY(), feet: b.y, crouching: p.crouching, h: b.h, crouchT: p.crouchT,
    head: p.head(point()).y, chest: p.chest(point()).y, sliding: p.sliding, speed: p.speed,
  };
}

// The release clock, rebuilt from its definition (git show d8022fd:src/player.js).
function releaseClock(frames) {
  let crouchT = 0;
  return frames.map((f) => {
    crouchT = damp(crouchT, f.crouch ? 1 : 0, OLD_RATE, f.dt);
    const eye = lerp(PLAYER.eye, PLAYER.crouchEye, crouchT);
    return { crouching: f.crouch, h: f.crouch ? PLAYER.crouchHeight : PLAYER.height, crouchT, eye, chest: lerp(1.25, 0.8, crouchT) };
  });
}

// Per-frame limits every case must meet: picture and shot together, no step in height or speed.
function checkRows(rows, dt, label) {
  let prev = null, prev2 = null;
  for (const [i, r] of rows.entries()) {
    assert.ok(Math.abs(r.gap) <= GAP, `${label} frame ${i}: picture ${(r.gap * 100).toFixed(2)} cm from the shot`);
    assert.ok(Math.abs(r.core) < 1e-9, `${label} frame ${i}: crouch eye differs between picture and shot`);
    if (prev2) {
      const acc = Math.abs(r.eye - 2 * prev.eye + prev2.eye);
      assert.ok(acc <= ACCEL * dt * dt, `${label} frame ${i}: eye speed changed by ${(acc / dt).toFixed(3)} m/s in a frame`);
    }
    prev2 = prev; prev = r;
  }
}

// Time from the key change until the eye is within 1 mm of its end height, on the frame grid.
function settleTime(rows, dt, pick, end) {
  const i = rows.findIndex((r) => Math.abs(pick(r) - end) <= MM);
  return i < 0 ? Infinity : (i + 1) * dt;
}

function crouchThenStand(hz) {
  const dt = 1 / hz, n = Math.round(hz * 0.9);
  const { p, cam } = spawn([floor], 0, 0, 0);
  frame(p, cam, dt, pad(new Set()));
  const down = [], up = [];
  for (let i = 0; i < n; i++) down.push(frame(p, cam, dt, pad(new Set(['KeyC']))));
  for (let i = 0; i < n; i++) up.push(frame(p, cam, dt, pad(new Set())));
  return { dt, down, up };
}

test('legacy movement profile: crouch eye: first frame under 1 cm at 60 Hz and 2.5 cm at 30 Hz, no step in speed, same total time as the release', () => {
  for (const hz of [60, 30]) {
    const { dt, down, up } = crouchThenStand(hz);
    for (const [name, rows, from, to] of [['crouch', down, PLAYER.eye, PLAYER.crouchEye], ['stand', up, PLAYER.crouchEye, PLAYER.eye]]) {
      const label = `${name} ${hz} Hz`;
      checkRows(rows, dt, label);
      const first = Math.abs(rows[0].eye - from);
      assert.ok(first < (hz === 60 ? 0.01 : 0.025), `${label} first frame ${(first * 100).toFixed(2)} cm`);
      const releaseFirst = (1 - Math.exp(-OLD_RATE * dt)) * SPAN;
      assert.ok(releaseFirst > (hz === 60 ? 0.12 : 0.2), `${label} release first frame ${releaseFirst}`);
      let largest = 0;
      for (let i = 1; i < rows.length; i++) largest = Math.max(largest, Math.abs(rows[i].eye - rows[i - 1].eye));
      assert.ok(largest < 0.04 * (60 / hz), `${label} largest frame ${(largest * 100).toFixed(2)} cm`);
      const ours = settleTime(rows, dt, (r) => r.eye, to);
      const release = settleTime(rows, dt, (r) => r.release - r.feet, to);
      assert.ok(Math.abs(ours - release) <= 0.02 + 1e-9, `${label}: ${ours.toFixed(3)} s against the release ${release.toFixed(3)} s`);
      assert.ok(Math.abs(release - Math.log(SPAN / MM) / OLD_RATE) <= dt + 1e-9);
      // zero speed at the end: the last frame that still moves moves well under a millimetre
      const end = rows.findIndex((r) => r.eye === to);
      assert.ok(end > 0 && end * dt <= PLAYER.crouchTime + 1e-9, `${label} reaches the end at ${end * dt}`);
      assert.ok(Math.abs(rows[end].eye - rows[end - 1].eye) < MM, `${label} arrives moving`);
    }
  }
});

test('legacy movement profile: crouch eye: the shot follows the picture; its height against the release is bounded and one-sided', () => {
  for (const hz of [60, 30]) {
    const { down, up } = crouchThenStand(hz);
    let worst = 0;
    // one-sided apart from the last millimetre, where the release is still creeping toward its end height
    for (const r of down) { assert.ok(r.shot >= r.release - MM, 'crouching: the shot is never lower than the release'); worst = Math.max(worst, r.shot - r.release); }
    for (const r of up) { assert.ok(r.shot <= r.release + MM, 'standing: the shot is never higher than the release'); worst = Math.max(worst, r.release - r.shot); }
    // Under 8 cm cannot be met: the release eye is 12.9 cm down after one 60 Hz frame, ours under 1 cm.
    assert.ok(worst > 0.25 && worst < 0.36, `${hz} Hz largest difference ${(worst * 100).toFixed(1)} cm`);
  }
});

test('legacy movement profile: crouch eye: every frame rate and a 100 ms hitch land on the same curve, with picture and shot together', () => {
  const curve = (t) => crouchEaseAt({ from: 0, v0: 0, to: 1, dur: PLAYER.crouchTime }, t).y;
  const dts = [1 / 60, 1 / 30, 0.1, 1 / 50, 1 / 45, 1 / 20, 1 / 60, 0.016, 0.033, 0.1, 1 / 60];
  const state = createCrouchEase();
  let t = 0;
  for (const dt of dts) {
    t += dt;
    assert.ok(Math.abs(crouchEaseStep(state, 1, dt) - curve(t)) < 1e-12, `module at ${t}`);
  }
  const { p, cam } = spawn([floor], 0, 0, 0);
  let tp = 0;
  const rows = [];
  for (const dt of dts) {
    tp += dt;
    const r = frame(p, cam, dt, pad(new Set(['KeyC'])));
    assert.ok(Math.abs(r.eye - (PLAYER.eye - SPAN * curve(tp))) < 1e-9, `player at ${tp}`);
    rows.push(r);
  }
  // a 100 ms first frame: 12 cm along the curve, where the release jumped 47 cm
  const hitch = spawn([floor], 0, 0, 0);
  const h = frame(hitch.p, hitch.cam, 0.1, pad(new Set(['KeyC'])));
  assert.ok(PLAYER.eye - h.eye < 0.13 && (1 - Math.exp(-OLD_RATE * 0.1)) * SPAN > 0.4, `hitch ${PLAYER.eye - h.eye}`);
  assert.ok(Math.abs(h.gap) <= GAP && Math.abs(h.core) < 1e-9);
  for (const r of rows) assert.ok(Math.abs(r.gap) <= GAP && Math.abs(r.core) < 1e-9);
  assert.equal(crouchEaseStep(createCrouchEase(), 1, 0), 0, 'a zero frame holds');
});

test('legacy movement profile: crouch eye: rapid toggles reverse from the current height and speed with no step', () => {
  // module: a reversal keeps height and speed at the moment of the change
  const s = createCrouchEase();
  for (let i = 0; i < 9; i++) crouchEaseStep(s, 1, 1 / 60);
  const { y, v } = s;
  crouchEaseStep(s, 0, 0);
  const start = crouchEaseAt(s, 0);
  assert.ok(Math.abs(start.y - y) < 1e-12 && Math.abs(start.v - v) < 1e-12 && v > 0);
  for (const hz of [60, 30]) {
    for (const every of [1, 2, 3, 7, 13]) {
      const dt = 1 / hz;
      const { p, cam } = spawn([floor], 0, 0, 0);
      const keys = new Set();
      const rows = [];
      for (let i = 0; i < hz * 3; i++) {
        if (i % every === 0) { if (keys.has('KeyC')) keys.delete('KeyC'); else keys.add('KeyC'); }
        rows.push(frame(p, cam, dt, pad(keys)));
      }
      checkRows(rows, dt, `toggle every ${every} @${hz}`);
      for (const r of rows) assert.ok(r.eye <= PLAYER.eye + 1e-12 && r.eye >= PLAYER.crouchEye - 1e-12);
    }
  }
});

test('legacy movement profile: crouch eye: walking, a stair flight and a slide keep picture and shot together', () => {
  for (const hz of [60, 30]) {
    const dt = 1 / hz;
    const flat = spawn([floor], 0, 0, 0);
    const move = new Set(['KeyW']);
    for (let i = 0; i < hz / 2; i++) frame(flat.p, flat.cam, dt, pad(move));
    move.add('KeyC');
    const walk = [];
    for (let i = 0; i < hz; i++) walk.push(frame(flat.p, flat.cam, dt, pad(move)));
    checkRows(walk, dt, `walking crouch @${hz}`);
    move.delete('KeyC');
    const rise = [];
    for (let i = 0; i < hz; i++) rise.push(frame(flat.p, flat.cam, dt, pad(move)));
    checkRows(rise, dt, `walking stand @${hz}`);

    const f = stairFlight(0, 0, 0, 1, 0, 3, 24, 6.4 / 24, 4 / 24);
    const solids = [{ minX: -6, maxX: 0, minY: -1, maxY: 0, minZ: -2, maxZ: 2 }];
    for (let i = 0; i < 24; i++) {
      solids.push({ minX: i * f.going, maxX: (i + 1) * f.going, minY: 0, maxY: (i + 1) * f.rise, minZ: -1.5, maxZ: 1.5, stair: f });
    }
    const st = spawn(solids, -1, 0, 0);
    const keys = new Set(['KeyW']);
    let on = false;
    for (let i = 0; i < hz * 4 && !on; i++) on = frame(st.p, st.cam, dt, pad(keys)).feet > 0.3 && !!st.p.body.stair;
    assert.ok(on, 'never reached the flight');
    keys.add('KeyC');
    const stair = [];
    for (let i = 0; i < hz * 0.7; i++) stair.push(frame(st.p, st.cam, dt, pad(keys)));
    for (const r of stair) assert.ok(Math.abs(r.gap) <= GAP && Math.abs(r.core) < 1e-9, `stair @${hz}`);

    const sl = spawn([floor], -6, 0, 0);
    const run = new Set(['KeyW', 'ShiftLeft']);
    for (let i = 0; i < hz && sl.p.speed < 6; i++) frame(sl.p, sl.cam, dt, pad(run));
    const first = frame(sl.p, sl.cam, dt, pad(new Set([...run, 'KeyC']), new Set(['KeyC'])));
    assert.ok(first.sliding && first.h === PLAYER.crouchHeight, `slide did not start @${hz}`);
    const slide = [first];
    for (let i = 0; i < hz; i++) slide.push(frame(sl.p, sl.cam, dt, pad(new Set(['KeyC']))));
    checkRows(slide, dt, `slide @${hz}`);
  }
});

test('legacy movement profile: crouch hit box, crouchT, head and chest keep the release timing for a recorded input sequence', () => {
  const dts = [];
  for (let i = 0; i < 40; i++) dts.push(1 / 60);
  dts.push(0.1, 1 / 30, 1 / 50, 1 / 20);
  for (let i = 0; i < 20; i++) dts.push(1 / 60);
  const frames = dts.map((dt, i) => ({ dt, crouch: (i >= 5 && i < 28) || (i >= 36 && i < 48) }));
  const expected = releaseClock(frames);
  const { p, cam } = spawn([floor], 0, 0, 0);
  frames.forEach((f, i) => {
    const r = frame(p, cam, f.dt, pad(new Set(f.crouch ? ['KeyC'] : [])));
    const e = expected[i];
    assert.equal(r.crouching, e.crouching);
    assert.equal(r.h, e.h);
    assert.equal(r.crouchT, e.crouchT);
    assert.equal(p.poseEyeY(), e.eye);
    assert.equal(r.head, r.feet + e.eye + 0.05);
    assert.equal(r.chest, r.feet + e.chest);
  });
});

test('legacy movement profile: crouch eye is not on the network crouch bit, the state message or the remote pose', () => {
  const src = readFileSync(new URL('../src/player.js', import.meta.url), 'utf8');
  assert.match(src, /this\.crouchT = damp\(this\.crouchT, this\.crouching \? 1 : 0, 14, dt\)/);
  assert.match(src, /b\.h = \(this\.crouching \? PLAYER\.crouchHeight : PLAYER\.height\) \* sc/);
  const soldier = readFileSync(new URL('../src/soldier.js', import.meta.url), 'utf8');
  assert.match(soldier, /st\.crouch \+= \(crouch - st\.crouch\) \* \(snap \? 1 : ease\(SOLDIER\.crouchRate, dt\)\)/);
  for (const file of ['net_special.js', 'net_states.js']) {
    const net = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(net, /eyeCrouch|crouchEase/);
  }
  assert.match(readFileSync(new URL('../src/net_special.js', import.meta.url), 'utf8'), /game\.player\.crouching \? 64 : 0/);

  const game = {
    arsenal: { current: 'ar', states: { ar: { reloading: false } }, spin: { spin: 0 }, flameT: 0, ads: 0, arcT: 0 },
    gadgets: { lock: { locking: false, locked: false } },
    player: { crouching: false, sliding: false, protectedUntil: 0, eyeCrouch: 0.5, crouchT: 1 },
    time: 0,
  };
  assert.equal(stateFx(game), 0);
  assert.equal(stateFx({ ...game, player: { ...game.player, crouching: true } }), 64);

  const bot = {
    body: { x: 0, y: 0, z: 0, vx: 0, vz: 0, onGround: true },
    game: { physics: new Physics([floor]), audio: {}, distTo() { return 0; }, panTo() { return 0; } },
    sliding: false, slide: 0, slideSnd: null, slideDustT: 0, slideSurf: '',
    crouching: false, crouchT: 0,
  };
  let expect = 0;
  for (let i = 0; i < 20; i++) {
    remoteSlide(bot, 1 / 60, 64);
    expect = damp(expect, 1, AI.crouchRate, 1 / 60);
    assert.equal(bot.crouchT, expect);
    assert.equal(bot.crouching, true);
  }
});

test('crouch eye: a teleport (spawn, respawn, round start) starts standing', () => {
  const { p, cam } = spawn([floor], 0, 0, 0);
  for (let i = 0; i < 60; i++) frame(p, cam, 1 / 60, pad(new Set(['KeyC'])));
  assert.equal(p.eyeY(), PLAYER.crouchEye);
  p.reset(5, 0, 5, 0);
  assert.equal(p.eyeY(), PLAYER.eye);
  const r = frame(p, cam, 1 / 60, pad(new Set()));
  assert.equal(r.eye, PLAYER.eye);
});

describe('crouch eye on the default (natural) Standard profile', () => {
  useDefaultStandardProfile();
  const together = (rows, label) => {
    for (const [i, r] of rows.entries()) {
      assert.ok(Math.abs(r.gap) <= GAP, `${label} frame ${i}: picture ${(r.gap * 100).toFixed(2)} cm from the shot`);
      assert.ok(Math.abs(r.core) < 1e-9, `${label} frame ${i}: crouch eye differs between picture and shot`);
      assert.ok(r.eye <= PLAYER.eye + 1e-12 && r.eye >= PLAYER.crouchEye - 1e-12, `${label} frame ${i}: eye out of range`);
    }
  };

  test('crouch, stand and rapid toggles keep picture and shot together; hit volumes follow the eye', () => {
    for (const hz of [60, 30]) {
      const { down, up } = crouchThenStand(hz);
      together(down, `crouch ${hz} Hz`);
      together(up, `stand ${hz} Hz`);
      assert.equal(down[down.length - 1].eye, PLAYER.crouchEye);
      assert.equal(up[up.length - 1].eye, PLAYER.eye);
      for (const every of [1, 2, 3, 7, 13]) {
        const dt = 1 / hz;
        const { p, cam } = spawn([floor], 0, 0, 0);
        const keys = new Set();
        const rows = [];
        for (let i = 0; i < hz * 3; i++) {
          if (i % every === 0) { if (keys.has('KeyC')) keys.delete('KeyC'); else keys.add('KeyC'); }
          rows.push(frame(p, cam, dt, pad(keys)));
          assert.equal(p.crouchT, p.eyeCrouch, 'natural: crouchT is the eye curve');
        }
        together(rows, `toggle every ${every} @${hz}`);
      }
    }
  });

  test('walking crouch and a slide keep picture and shot together', () => {
    for (const hz of [60, 30]) {
      const dt = 1 / hz;
      const flat = spawn([floor], 0, 0, 0);
      const move = new Set(['KeyW']);
      for (let i = 0; i < hz / 2; i++) frame(flat.p, flat.cam, dt, pad(move));
      move.add('KeyC');
      const walk = [];
      for (let i = 0; i < hz; i++) walk.push(frame(flat.p, flat.cam, dt, pad(move)));
      together(walk, `walking crouch @${hz}`);
      const sl = spawn([floor], -6, 0, 0);
      const run = new Set(['KeyW', 'ShiftLeft']);
      for (let i = 0; i < hz && sl.p.speed < 6; i++) frame(sl.p, sl.cam, dt, pad(run));
      const first = frame(sl.p, sl.cam, dt, pad(new Set([...run, 'KeyC']), new Set(['KeyC'])));
      assert.ok(first.sliding, `slide did not start @${hz}`);
      const slide = [first];
      for (let i = 0; i < hz; i++) slide.push(frame(sl.p, sl.cam, dt, pad(new Set(['KeyC']))));
      together(slide, `slide @${hz}`);
    }
  });
});
