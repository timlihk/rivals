// Grapple gun reducer (src/special_grapple.js): state machine, rope, enemy pull, validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GRAPPLE } from '../src/config_specials.js';
import { createGrapple, grappleStep } from '../src/special_grapple.js';

const DT = 1 / 60;
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);
const v = (x, y, z) => ({ x, y, z });
const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const scale = (a, k) => v(a.x * k, a.y * k, a.z * k);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.hypot(a.x, a.y, a.z);
const has = (s, type, reason) => s.events.some((e) => e.type === type && (reason === undefined || e.reason === reason));

function walkFinite(value, path = 'root') {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is not finite`);
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (typeof value === 'function') return;
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i++) walkFinite(value[keys[i]], `${path}.${keys[i]}`);
}

function freezeDeep(o) {
  if (!o || typeof o !== 'object' || Object.isFrozen(o)) return o;
  for (const k of Object.keys(o)) freezeDeep(o[k]);
  return Object.freeze(o);
}

function hand(over) {
  const base = createGrapple();
  return { ...base, ...over };
}

const origin = v(0, 1, 0);
const aim = v(0, 0, -1);

test('idle, flying, attached, reeling, released, then idle again', () => {
  const hit = { t: 20, point: v(0, 1, -20), tag: 'world' };
  let s = createGrapple();
  assert.equal(s.phase, 'idle');
  assert.equal(s.hud.hint, 'ready');
  s = grappleStep(s, { fire: true, origin, pos: origin, aim, vel: v(0, 0, 0), hit }, 0.05);
  assert.equal(s.phase, 'flying');
  assert.equal(s.hud.hint, 'flying');
  assert.ok(s.hookDist > 0 && s.hookDist < 20);
  assert.ok(has(s, 'fire'));
  const left = (20 - s.hookDist) / GRAPPLE.hookSpeed;
  s = grappleStep(s, { origin, pos: origin, aim, hit }, left + 0.01);
  assert.equal(s.phase, 'attached');
  assert.equal(s.kind, 'world');
  assert.ok(has(s, 'attach'));
  assert.ok(s.rope.taut);
  s = grappleStep(s, { origin, pos: origin, aim }, GRAPPLE.autoReelDelay);
  assert.equal(s.phase, 'reeling');
  assert.equal(s.hud.hint, 'reel');
  s = grappleStep(s, { jump: true, origin, pos: origin, aim, vel: v(0, 0, 0) }, DT);
  assert.equal(s.phase, 'released');
  assert.ok(has(s, 'release', 'jump'));
  assert.equal(s.fallGuard, GRAPPLE.fallGuard);
  assert.equal(s.hud.hint, 'cooldown');
  s = grappleStep(s, { origin, pos: origin, aim }, GRAPPLE.cooldown);
  assert.equal(s.phase, 'idle');
  assert.equal(s.anchor, null);
  walkFinite(s);
});

test('a second fire press releases; a miss does not waive fall damage', () => {
  const hit = { t: 8, point: v(0, 1, -8) }; // tag omitted: world
  let s = grappleStep(createGrapple(), { fire: true, origin, pos: origin, aim, hit }, 8 / GRAPPLE.hookSpeed + 0.01);
  assert.equal(s.kind, 'world');
  s = grappleStep(s, { fire: true, origin, pos: origin, aim, vel: v(0, -40, 0) }, DT);
  assert.ok(has(s, 'release', 'fire'));
  assert.equal(s.fallGuard, GRAPPLE.fallGuard);
  const out = add(v(0, -40, 0), s.dv);
  close(len(out), GRAPPLE.releaseMaxSpeed, 1e-6);
  // sky, moving, broken and an unknown tag are misses, and a miss sets no fall waiver
  for (const tag of ['sky', 'moving', 'broken', 'vehicle']) {
    const shot = grappleStep(createGrapple(), {
      fire: true, origin, pos: origin, aim, hit: { t: 6, point: v(0, 1, -6), tag },
    }, 1);
    assert.equal(shot.phase, 'released', tag);
    assert.ok(shot.events.some((e) => e.type === 'miss'), tag);
    assert.equal(shot.fallGuard, 0, tag);
    assert.ok(shot.cooldown >= GRAPPLE.missCooldown - 1, tag);
  }
});

test('a null ray is a range miss, and fire without a query throws', () => {
  const shot = grappleStep(createGrapple(), { fire: true, origin, pos: origin, aim, hit: null }, 1);
  assert.ok(has(shot, 'miss', 'range'));
  assert.equal(shot.anchor, null);
  assert.throws(() => grappleStep(createGrapple(), { fire: true, origin, pos: origin, aim }, DT), TypeError);
  assert.throws(() => grappleStep(createGrapple(), { fire: true, origin, pos: origin, aim, hit: { t: 1 } }, -0.01), RangeError);
  assert.throws(() => grappleStep(createGrapple(), null, NaN), TypeError);
  assert.throws(() => grappleStep(createGrapple(), 4, DT), TypeError);
  const held = grappleStep(createGrapple(), { fire: true, origin, pos: origin, aim, hit: { t: 4, point: v(0, 1, -4) } }, 0);
  assert.equal(held.phase, 'flying');
  assert.equal(held.hookDist, 0);
});

test('a shrunk player is refused, and a cooldown blocks the next shot', () => {
  const refused = grappleStep(createGrapple(), {
    fire: true, small: true, origin, pos: origin, aim, hit: { t: 4, point: v(0, 1, -4) },
  }, DT);
  assert.equal(refused.phase, 'idle');
  assert.ok(has(refused, 'refused', 'small'));
  const allowed = grappleStep(createGrapple(), {
    fire: true, small: true, allowGrapple: true, origin, pos: origin, aim, hit: { t: 4, point: v(0, 1, -4) },
  }, DT);
  assert.equal(allowed.phase, 'flying');
  let s = grappleStep(createGrapple(), {
    fire: true, origin, pos: origin, aim, hit: { t: 3, point: v(0, 1, -3), tag: 'sky' },
  }, 1);
  assert.equal(s.phase, 'released');
  s = grappleStep(s, { fire: true, origin, pos: origin, aim, hit: { t: 3, point: v(0, 1, -3) } }, 0.05);
  assert.equal(s.phase, 'released');
  assert.ok(!has(s, 'fire'));
});

test('the rope keeps distance and keeps tangential speed', () => {
  const anchor = v(0, 10, 0);
  let pos = v(5.02, 10, 0);
  let vel = v(0, 0, 6);
  let s = hand({
    phase: 'attached', kind: 'world', t: 0, anchor, length: 5, hookDist: 5,
    aim: v(1, 0, 0), origin: v(5.02, 10, 0),
  });
  const n0 = scale(sub(anchor, pos), 1 / len(sub(anchor, pos)));
  s = grappleStep(s, { pos, vel, origin: pos }, DT);
  assert.equal(s.phase, 'attached');
  close(s.dv.y, 0, 1e-9);
  close(s.dv.z, 0, 1e-9);
  assert.ok(s.dv.x < 0);
  const swung = add(vel, s.dv);
  close(swung.z, 6, 1e-6);
  const tang0 = sub(vel, scale(n0, dot(vel, n0)));
  const tang1 = sub(swung, scale(n0, dot(swung, n0)));
  close(tang1.x, tang0.x, 1e-6);
  close(tang1.z, tang0.z, 1e-6);

  pos = v(5, 10, 0);
  vel = v(0, 0, 6);
  let sawRope = false;
  s = hand({
    phase: 'attached', kind: 'world', t: 0, anchor, length: 5, hookDist: 5,
    aim: v(1, 0, 0), origin: pos,
  });
  for (let i = 0; i < 120; i++) {
    vel = v(vel.x, vel.y - 20 * DT, vel.z);
    const n = sub(anchor, pos);
    const nd = scale(n, 1 / len(n));
    const tang = sub(vel, scale(nd, dot(vel, nd)));
    s = grappleStep(s, { pos, vel, origin: pos }, DT);
    const vel2 = add(vel, s.dv);
    if (len(vel2) < GRAPPLE.maxSpeed - 0.05 && s.phase !== 'released' && s.phase !== 'idle') {
      const tang2 = sub(vel2, scale(nd, dot(vel2, nd)));
      close(tang2.x, tang.x, 1e-5);
      close(tang2.y, tang.y, 1e-5);
      close(tang2.z, tang.z, 1e-5);
    }
    vel = vel2;
    pos = add(pos, scale(vel, DT));
    if (s.phase === 'attached' || s.phase === 'reeling') {
      const d = len(sub(pos, anchor));
      assert.ok(d <= s.length + 0.05, `frame ${i} dist ${d} length ${s.length}`);
      sawRope = true;
    }
    walkFinite(s);
    walkFinite(pos);
  }
  assert.equal(sawRope, true);
});

test('an enemy pull stops short of a wall and does not shove the shooter', () => {
  const wall = 5;
  const raycast = (x, y, z, dx, dy, dz, maxDist) => {
    if (dx >= -1e-9) return null;
    const t = (wall - x) / dx;
    if (t >= 0 && t <= maxDist + 1e-9) return t; // a bare distance, the other accepted ray shape
    return null;
  };
  let foe = v(8, 1, 0);
  let s = hand({
    phase: 'attached', kind: 'enemy', t: 0, anchor: v(8, 1, 0), targetId: 4, length: 8,
    aim: v(1, 0, 0), origin,
  });
  const shooter = v(0, 1, 0);
  s = grappleStep(s, { pos: shooter, origin, vel: v(0, 0, 0), target: { ...foe, id: 4 }, raycast }, 1);
  assert.ok(s.enemy);
  assert.ok(s.enemy.blocked);
  assert.equal(s.enemy.stun, GRAPPLE.enemyStun);
  assert.equal(s.enemy.dmg, GRAPPLE.enemyDmg);
  foe = add(foe, s.enemy.move);
  assert.ok(foe.x >= wall + GRAPPLE.enemyPullMargin - 1e-6, `crossed the wall: ${foe.x}`);
  close(s.dv.x, 0, 1e-9);
  close(s.dv.y, 0, 1e-9);
  close(s.dv.z, 0, 1e-9);
  s = grappleStep(s, { pos: shooter, origin, vel: v(4, 0, 0), target: { ...foe, id: 4 }, raycast }, 0.05);
  assert.ok(has(s, 'release', 'pull'));
  assert.equal(s.fallGuard, 0);
  close(len(s.dv), 0, 1e-9); // a pull release does not cap or shove the shooter
  if (s.enemy) foe = add(foe, s.enemy.move);
  assert.ok(foe.x >= wall + GRAPPLE.enemyPullMargin - 1e-6);
});

test('a clear pull is capped, stuns once, and stops short of the shooter', () => {
  let foe = v(8, 1, 0);
  let s = hand({
    phase: 'attached', kind: 'enemy', t: 0.2, anchor: { ...foe }, targetId: 4, length: 8, yanked: false,
    aim: v(1, 0, 0), origin,
  });
  const shooter = v(0, 1, 0);
  let stunned = 0;
  for (let i = 0; i < 8 && s.phase !== 'released'; i++) {
    s = grappleStep(s, { pos: shooter, origin, target: { ...foe, id: 4 } }, 0.2);
    const pull = s.events.find((e) => e.type === 'pull');
    if (pull) {
      if (pull.stun > 0) stunned += 1;
      else assert.equal(pull.dmg, 0);
      if (s.enemy) foe = add(foe, s.enemy.move);
    }
    assert.ok(foe.x >= shooter.x + GRAPPLE.enemyGap - 1e-4);
    walkFinite(s);
  }
  assert.equal(stunned, 1);
  assert.ok(has(s, 'release', 'pull'));
  assert.ok(len(sub(foe, v(8, 1, 0))) <= GRAPPLE.enemyPullMax + 1e-4);
});

test('near a ledge, a broken line of sight, and arriving all let go', () => {
  const anchor = v(0, 4, 0);
  const pos = v(0, 2, 0);
  let s = hand({ phase: 'attached', kind: 'world', t: 0, anchor, length: 5, aim: v(0, 1, 0), origin: pos });
  s = grappleStep(s, { pos, origin: pos, vel: v(0, 0, 0) }, DT);
  assert.equal(s.nearLedge, true);
  assert.equal(s.hud.hint, 'ledge');
  assert.equal(s.hud.nearLedge, true);
  s = grappleStep(s, { jump: true, pos, origin: pos, vel: v(0, 0, 0) }, DT);
  assert.equal(s.nearLedge, true);
  assert.ok(has(s, 'release', 'jump'));

  const far = v(0, 0, 0);
  const nail = v(0, 0, -10);
  let blocked = true;
  const raycast = () => (blocked ? { t: 2 } : null);
  s = hand({ phase: 'attached', kind: 'world', t: 0, anchor: nail, length: 10, aim, origin: far });
  s = grappleStep(s, { pos: far, origin: far, vel: v(0, 0, 0), raycast }, 0.1);
  assert.ok(s.phase === 'attached' || s.phase === 'reeling');
  assert.ok(s.losTime > 0);
  blocked = false;
  s = grappleStep(s, { pos: far, origin: far, vel: v(0, 0, 0), raycast }, 0.1);
  assert.equal(s.losTime, 0);
  blocked = true;
  s = grappleStep(s, { pos: far, origin: far, vel: v(0, 0, 0), raycast }, GRAPPLE.losGrace);
  assert.ok(has(s, 'release', 'los'));
  assert.equal(s.fallGuard, GRAPPLE.fallGuard);

  const closePos = v(0, 0, -9.2);
  s = hand({ phase: 'attached', kind: 'world', t: 0, anchor: nail, length: 10, aim, origin: closePos });
  s = grappleStep(s, { pos: closePos, origin: closePos, vel: v(0, 0, 0) }, DT);
  assert.ok(has(s, 'release', 'arrive'));
});

test('the reducer does not mutate its arguments and never emits NaN', () => {
  const state = freezeDeep(createGrapple());
  const input = freezeDeep({
    fire: true, origin: { ...origin }, pos: { ...origin }, aim: { ...aim }, vel: v(0, 0, 0),
    hit: { t: 5, point: v(0, 1, -5), tag: 'world' },
  });
  const before = JSON.stringify(state);
  const out = grappleStep(state, input, DT);
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(out, state);
  walkFinite(out);
  let s = out;
  const pos = { ...origin };
  for (let i = 0; i < 40; i++) {
    s = grappleStep(s, {
      origin: pos, pos, aim, vel: v(0, -2, 0),
      jump: i === 20, release: i === 10,
      hit: { t: 5, point: v(0, 1, -5), tag: 'world' },
    }, DT);
    walkFinite(s);
  }
});
