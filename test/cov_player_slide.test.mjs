// SlideCtl wiring: when a slide may start, how move / post / jump / end hand the body back,
// and that speed and the smoothed strength stay finite. The pure slide maths has its own tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SlideCtl } from '../src/player_slide.js';
import { Stamina } from '../src/stamina.js';
import { Physics } from '../src/physics.js';
import { PLAYER, STAMINA, NOISE } from '../src/config.js';
import { SLIDE } from '../src/config_move.js';

const floor = { minX: -20, maxX: 20, minY: -1, maxY: 0, minZ: -20, maxZ: 20, surface: 'concrete' };

function rig(extra = []) {
  const noises = [], dust = [], lands = [];
  const physics = new Physics([floor, ...extra]);
  const input = { touch: false, cleared: false, down: new Set(), hit(k) { return this.down.has(k); }, clearCrouchToggle() { this.cleared = true; } };
  const stamina = new Stamina(STAMINA);
  const body = { x: 0, y: 0, z: 0, vx: 8, vz: 0, vy: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true, hitWall: false };
  const p = {
    body, stamina, frozen: false, sprinting: true, crouching: false, yaw: 0,
    shake: 0, landDip: 0, sliding: false, slide: 0,
    game: {
      myId: 1, physics,
      audio: { land(v) { lands.push(v); } },
      fx: { spawn(o) { dust.push(o); }, S: { glow: {}, smoke: {} } },
      noise(x, y, z, r, id) { noises.push({ x, y, z, r, id }); },
    },
  };
  return { p, input, stamina, body, noises, dust, lands, ctl: new SlideCtl(p) };
}

function press(r) { r.input.down = new Set(['KeyC']); }

test('a sprinting crouch on the ground spends stamina once and slides', () => {
  const r = rig();
  press(r);
  r.input.touch = true;
  r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
  assert.equal(r.ctl.state.active, true);
  assert.equal(r.p.sliding, true);
  assert.equal(r.p.crouching, true);
  assert.equal(r.body.h, PLAYER.crouchHeight);
  assert.equal(r.stamina.value, STAMINA.max - SLIDE.staminaCost);
  assert.equal(r.noises.length, 1);
  assert.equal(r.noises[0].r, NOISE.slide);
  assert.equal(r.input.cleared, true);
  assert.ok(r.ctl.state.speed >= SLIDE.minSpeed && r.ctl.state.speed <= SLIDE.maxStart);
  const left = r.stamina.value;
  r.ctl.pre(r.input, 1, 0, 1, 1 / 60);
  assert.equal(r.stamina.value, left);
});

test('a slide does not start when frozen, walking, slow, dry, or cooling down', () => {
  const cases = [
    (r) => { r.p.frozen = true; },
    (r) => { r.p.sprinting = false; },
    (r) => { r.body.vx = 1; r.body.vz = 0; },
    (r) => { r.stamina.value = 0; r.stamina.exhausted = true; },
  ];
  for (const set of cases) {
    const r = rig();
    set(r);
    const before = r.stamina.value;
    press(r);
    r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
    assert.equal(r.ctl.state.active, false);
    assert.equal(r.stamina.value, before);
    assert.equal(r.p.sliding, false);
  }
  const r = rig();
  press(r);
  r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
  r.ctl.end('slow');
  r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
  assert.equal(r.ctl.state.active, false, 'still inside the cooldown');
  r.ctl.pre(r.input, 0, 0, 0, SLIDE.cooldown);
  assert.equal(r.ctl.state.active, true);
});

test('move writes the slide velocity and post ends on a wall', () => {
  const r = rig();
  press(r);
  r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
  r.ctl.move(1 / 60);
  assert.ok(Math.abs(r.body.vx - r.ctl.state.dx * r.ctl.state.speed) < 1e-9);
  assert.ok(Math.abs(r.body.vz - r.ctl.state.dz * r.ctl.state.speed) < 1e-9);
  r.body.hitWall = true;
  r.body.vx = 0;
  r.body.vz = 0;
  r.ctl.post(1 / 60);
  assert.equal(r.ctl.state.active, false);
  assert.equal(r.ctl.state.ended, 'wall');
  assert.equal(r.lands.length, 1);
  assert.equal(r.lands[0], 4);
  assert.ok(r.p.landDipGoal >= 0.05); // the camera eases into the dip (eye_follow.js landDipStep)
  assert.equal(r.p.sliding, false);
});

test('post follows the ground down a step and ends once the slide is slow', () => {
  const r = rig();
  press(r);
  r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
  r.body.y = 0.2;
  r.body.onGround = false;
  r.body.vy = 0;
  r.ctl.post(1 / 60);
  assert.equal(r.body.onGround, true);
  assert.ok(r.body.y < 0.02, `feet left at ${r.body.y}`);
  assert.equal(r.ctl.state.active, true);
  r.ctl.state.speed = SLIDE.endSpeed - 0.01;
  r.ctl.post(1 / 60);
  assert.equal(r.ctl.state.ended, 'slow');
  assert.equal(r.ctl.state.active, false);
});

test('a slide-jump keeps a share of the speed and stands up; a blocked ceiling refuses it', () => {
  const open = rig();
  press(open);
  open.ctl.pre(open.input, 0, 0, 0, 1 / 60);
  const speed = open.ctl.state.speed;
  assert.equal(open.ctl.jump(), true);
  assert.equal(open.ctl.state.ended, 'jump');
  assert.equal(open.p.crouching, false);
  assert.equal(open.body.h, PLAYER.height);
  assert.ok(Math.abs(Math.hypot(open.body.vx, open.body.vz) - speed * SLIDE.jumpKeep) < 1e-9);
  assert.equal(open.ctl.jump(), false);

  const lid = { minX: -2, maxX: 2, minY: 1.2, maxY: 2, minZ: -2, maxZ: 2 };
  const shut = rig([lid]);
  press(shut);
  shut.ctl.pre(shut.input, 0, 0, 0, 1 / 60);
  assert.equal(shut.body.h, PLAYER.crouchHeight);
  assert.equal(shut.ctl.jump(), false);
  assert.equal(shut.ctl.state.active, true);
});

test('end is a no-op while idle, and a slow end does not stop a sound that already finished', () => {
  const r = rig();
  r.ctl.end('wall');
  assert.equal(r.lands.length, 0);
  press(r);
  r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
  let stopped = false;
  r.ctl.snd = { stop() { stopped = true; } };
  r.ctl.end('slow');
  assert.equal(stopped, false);
  assert.equal(r.ctl.snd, null);
  assert.equal(r.ctl.state.active, false);
});

test('the smoothed strength stays finite and in range, and reset clears the slide', () => {
  const r = rig();
  press(r);
  r.ctl.pre(r.input, 0, 0, 0, 1 / 60);
  for (let i = 0; i < 30; i++) {
    r.ctl.move(1 / 60);
    r.ctl.post(1 / 60);
    r.ctl.update(1 / 60);
    assert.ok(Number.isFinite(r.ctl.state.speed));
    assert.ok(r.ctl.state.speed >= 0);
    assert.ok(r.p.slide >= 0 && r.p.slide <= 1);
  }
  r.ctl.end('slow');
  r.ctl.update(1);
  assert.equal(r.p.slide, 0);
  r.p.slide = 0.4;
  r.p.sliding = true;
  r.ctl.reset();
  assert.equal(r.p.sliding, false);
  assert.equal(r.p.slide, 0);
  assert.equal(r.ctl.state.active, false);
});
