import test from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE } from '../src/config_move.js';
import { PLAYER, STAMINA, NOISE } from '../src/config.js';
import { Stamina } from '../src/stamina.js';
import {
  createSlide, resetSlide, canStart, start, startSpeed, decel, measureGrade, steer, step, wallContact,
  endReason, finish, tickCooldown, jumpSpeed, intensity, simulate,
} from '../src/slide_math.js';

const sprintCtx = (o = {}) => ({ sprinting: true, onGround: true, speed: PLAYER.sprint, stamina: 100, exhausted: false, ...o });

test('trigger: needs a sprint on the ground above the minimum speed, stamina and no cooldown', () => {
  const s = createSlide();
  assert.equal(canStart(SLIDE, s, sprintCtx()), true);
  assert.equal(canStart(SLIDE, s, sprintCtx({ sprinting: false })), false);
  assert.equal(canStart(SLIDE, s, sprintCtx({ onGround: false })), false);
  assert.equal(canStart(SLIDE, s, sprintCtx({ speed: SLIDE.minSpeed - 0.1 })), false);
  assert.equal(canStart(SLIDE, s, sprintCtx({ speed: PLAYER.walk })), false);
  assert.equal(canStart(SLIDE, s, sprintCtx({ stamina: SLIDE.staminaCost - 1 })), false);
  assert.equal(canStart(SLIDE, s, sprintCtx({ exhausted: true })), false);
  s.cooldown = 0.1;
  assert.equal(canStart(SLIDE, s, sprintCtx()), false);
  s.cooldown = 0; s.active = true;
  assert.equal(canStart(SLIDE, s, sprintCtx()), false);
});

test('start: boosts along the movement direction, capped', () => {
  const s = createSlide();
  assert.equal(start(SLIDE, s, 0, 0), false);
  assert.ok(start(SLIDE, s, 3, -4));            // moving at 5 m/s toward +x / -z
  assert.ok(Math.abs(s.dx - 0.6) < 1e-9 && Math.abs(s.dz + 0.8) < 1e-9);
  assert.equal(s.speed, 5 + SLIDE.boost);
  assert.equal(startSpeed(SLIDE, 20), SLIDE.maxStart);
  assert.ok(startSpeed(SLIDE, PLAYER.sprint) > PLAYER.sprint);
});

test('flat ground: from a sprint the slide lasts 0.9-1.2 s and covers 6-8 m', () => {
  const r = simulate(SLIDE, PLAYER.sprint, 0);
  assert.equal(r.reason, 'slow');
  assert.ok(r.time >= 0.9 && r.time <= 1.2, 'time ' + r.time);
  assert.ok(r.dist >= 6 && r.dist <= 8, 'dist ' + r.dist);
  // analytic check: constant deceleration from v0 to endSpeed
  const v0 = startSpeed(SLIDE, PLAYER.sprint), a = SLIDE.friction;
  assert.ok(Math.abs(r.time - (v0 - SLIDE.endSpeed) / a) < 0.02);
  assert.ok(Math.abs(r.dist - (v0 * v0 - SLIDE.endSpeed ** 2) / (2 * a)) < 0.1);
  // the slowest start still slides a useful way
  const slow = simulate(SLIDE, SLIDE.minSpeed, 0);
  assert.ok(slow.dist > 4 && slow.dist < r.dist);
});

test('ramps: downhill keeps momentum, uphill loses it faster', () => {
  const flat = simulate(SLIDE, PLAYER.sprint, 0);
  const down = simulate(SLIDE, PLAYER.sprint, -3 / 7);  // a steep ramp, going down
  const up = simulate(SLIDE, PLAYER.sprint, 3 / 7);
  assert.ok(down.dist > flat.dist * 1.8, 'down ' + down.dist);
  assert.ok(up.dist < flat.dist * 0.6, 'up ' + up.dist);
  assert.ok(up.time < flat.time);
  assert.ok(decel(SLIDE, -3 / 7) < SLIDE.friction * 0.3);
  // a steep slope speeds up but never beyond maxSpeed, and the slide still ends on time
  const steep = simulate(SLIDE, PLAYER.sprint, -1);
  assert.equal(steep.reason, 'time');
  assert.ok(steep.endSpeed <= SLIDE.maxSpeed + 1e-9);
});

test('grade measurement smooths stepped rises', () => {
  const s = createSlide();
  for (let i = 0; i < 120; i++) measureGrade(SLIDE, s, 0.43 * 0.1, 0.1, 1 / 60);
  assert.ok(Math.abs(s.grade - 0.43) < 0.01);
  const before = s.grade;
  measureGrade(SLIDE, s, 0, 0, 1 / 60);               // no movement: unchanged
  assert.equal(s.grade, before);
  const t = createSlide();
  measureGrade(SLIDE, t, 0.15, 0.1, 1 / 60);          // one step-up spike moves it only part way
  assert.ok(t.grade > 0 && t.grade < 0.4);
});

test('steering is limited and ignores pulling back', () => {
  const s = createSlide();
  start(SLIDE, s, 0, -8);                               // heading -z
  steer(SLIDE, s, 1, 0, 0.1);                           // want +x (90 deg right)
  const ang = Math.abs(Math.atan2(s.dx, -s.dz));
  assert.ok(Math.abs(ang - SLIDE.steer * 0.1) < 1e-6);
  const dx = s.dx, dz = s.dz;
  steer(SLIDE, s, 0, 1, 0.1);                           // straight back: no change
  assert.equal(s.dx, dx); assert.equal(s.dz, dz);
  steer(SLIDE, s, 0, 0, 0.1);
  assert.equal(s.dx, dx);
  assert.ok(Math.abs(Math.hypot(s.dx, s.dz) - 1) < 1e-9);
});

test('end conditions: slow, airborne, time, wall; airborne time does not brake', () => {
  const s = createSlide();
  start(SLIDE, s, 0, -PLAYER.sprint);
  const v = s.speed;
  step(SLIDE, s, 0.1, false);
  assert.equal(s.speed, v);
  assert.equal(endReason(SLIDE, s), '');
  step(SLIDE, s, SLIDE.airGrace + 0.05, false);
  assert.equal(endReason(SLIDE, s), 'air');
  step(SLIDE, s, 0.01, true);                           // landing again resets the air timer
  assert.equal(s.air, 0);
  s.t = SLIDE.maxTime; assert.equal(endReason(SLIDE, s), 'time');
  s.t = 0; s.speed = SLIDE.endSpeed - 0.01; assert.equal(endReason(SLIDE, s), 'slow');
  // walls: head-on ends, a glancing contact slides along with what is left
  const w = createSlide();
  start(SLIDE, w, 0, -PLAYER.sprint);
  assert.equal(wallContact(SLIDE, w, 0, 0), false);
  assert.equal(wallContact(SLIDE, w, 1, 0), false);
  assert.equal(wallContact(SLIDE, w, w.speed * 0.8, 0), true);
  assert.ok(Math.abs(w.dx - 1) < 1e-9 && Math.abs(w.dz) < 1e-9);
});

test('cooldown after a slide, slide-jump keeps part of the speed', () => {
  const s = createSlide();
  start(SLIDE, s, 0, -PLAYER.sprint);
  const j = jumpSpeed(SLIDE, s);
  assert.ok(j > PLAYER.sprint * 0.9 && j < s.speed);
  assert.ok(intensity(SLIDE, s) > 0.9);
  finish(SLIDE, s, 'jump');
  assert.equal(s.active, false); assert.equal(s.ended, 'jump');
  assert.equal(intensity(SLIDE, s), 0);
  assert.equal(s.cooldown, SLIDE.cooldown);
  assert.equal(canStart(SLIDE, s, sprintCtx()), false);
  tickCooldown(s, SLIDE.cooldown / 2);
  assert.equal(canStart(SLIDE, s, sprintCtx()), false);
  tickCooldown(s, SLIDE.cooldown);
  assert.equal(s.cooldown, 0);
  assert.equal(canStart(SLIDE, s, sprintCtx()), true);
  resetSlide(s);
  assert.equal(s.active, false); assert.equal(s.cooldown, 0);
});

test('stamina cost: each slide spends staminaCost, chaining runs dry', () => {
  const st = new Stamina(STAMINA), s = createSlide();
  let slides = 0;
  for (let i = 0; i < 20; i++) {
    const ctx = sprintCtx({ stamina: st.value, exhausted: st.exhausted });
    if (!canStart(SLIDE, s, ctx) || !st.spend(SLIDE.staminaCost)) break;
    slides++;
    start(SLIDE, s, 0, -PLAYER.sprint);
    finish(SLIDE, s, 'slow');
    tickCooldown(s, SLIDE.cooldown);
  }
  assert.equal(slides, Math.floor(STAMINA.max / SLIDE.staminaCost));
  assert.ok(st.value < SLIDE.staminaCost);
  assert.equal(st.spend(SLIDE.staminaCost), false);
  assert.ok(st.value >= 0);
});

test('a slide is louder to the AI than a walk step', () => {
  assert.ok(NOISE.slide > NOISE.walkStep);
  assert.ok(SLIDE.ai.chance.ROOKIE === undefined);
});
