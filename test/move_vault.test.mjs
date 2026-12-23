// Vault / mantle detector and reducer (src/move_vault.js): the detector cases, answered by the game's own
// collision code (src/physics.js) behind the small query interface, the path over the obstacle, the
// validated end point, the cancel rules and the validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import {
  VAULT, createVault, detectVault, facingDir, vaultPoint, vaultReady, vaultStart, vaultStep,
} from '../src/move_vault.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);
const DT = 1 / 60;

const box = (x0, y0, z0, x1, y1, z1) => ({ minX: x0, minY: y0, minZ: z0, maxX: x1, maxY: y1, maxZ: z1, surface: 'stone' });
const FLOOR = box(-30, -1, -30, 30, 0, 30);
// a wall across the way: its face is 0.7 m ahead of the body centre (0.36 m from the capsule surface)
const WALL = (h, thick = 0.4, face = -0.7) => box(-5, 0, face - thick, 5, h, face);

// the query interface the module asks for, answered by Physics
function queryFor(solids, floor = FLOOR) {
  const phys = new Physics([floor, ...solids]), hit = {};
  return {
    raycast: (ox, oy, oz, dx, dy, dz, max) => { phys.raycast(ox, oy, oz, dx, dy, dz, max, hit); return hit.t; },
    boxFree: (x, y, z, r, h) => phys.boxFree(x, y, z, r, h),
  };
}

const BODY = Object.freeze({ x: 0, y: 0, z: 0, r: 0.34, h: 1.8, onGround: true });
const STILL = Object.freeze({ vx: 0, vz: 0 });
const detect = (q, body = BODY, vel = STILL, yaw = 0) => detectVault(body, yaw, vel, q);
const play = (plan, q, dt = DT, input = {}) => {
  let s = vaultStart(null, plan);
  for (let i = 0; i < 2000 && s.active; i++) s = vaultStep(s, { query: q, ...input }, dt);
  return s;
};

test('a low thin wall with open ground behind it is a vault', () => {
  const p = detect(queryFor([WALL(0.9)]));
  assert.equal(p.ok, true);
  assert.equal(p.kind, 'vault');
  close(p.top, 0.9, 1e-6);
  assert.ok(Math.abs(p.thickness - 0.4) <= VAULT.thickStep, 'thickness ' + p.thickness);
  assert.deepEqual(p.start, { x: 0, y: 0, z: 0 });
  close(p.dirX, 0); close(p.dirZ, -1);                     // yaw 0 looks down -z
  close(p.apex.y, 0.9 + VAULT.clear);
  close(p.end.z, -(0.7 + p.thickness + BODY.r + VAULT.landGap));
  close(p.end.y, 0, 1e-6);                                 // the ground behind the wall
  close(p.duration, VAULT.vaultTime + VAULT.timePerMetre * p.top);
  assert.equal(p.radius, BODY.r);
  assert.ok(p.riseEnd > 0 && p.flatEnd > p.riseEnd && p.flatEnd < 1);
});

test('a ledge between 1.2 and 2.1 m with standing room on top is a mantle', () => {
  const p = detect(queryFor([box(-5, 0, -6, 5, 1.6, -0.7)]));
  assert.equal(p.ok, true);
  assert.equal(p.kind, 'mantle');
  close(p.top, 1.6, 1e-6);
  close(p.end.y, 1.6, 1e-6);                                // standing on the ledge
  close(p.end.z, -(0.7 + BODY.r + VAULT.mantleInset));
  close(p.apex.y, 1.6 + VAULT.clear);
  assert.equal(p.thickness, Infinity);
  close(p.duration, VAULT.mantleTime + VAULT.timePerMetre * p.top);
  // no standing room on the ledge (a roof over it): no mantle
  const roofed = detect(queryFor([box(-5, 0, -6, 5, 1.6, -0.7), box(-5, 2.2, -6, 5, 3, -1.0)]));
  assert.equal(roofed.ok, false);
  assert.equal(roofed.reason, 'no-room');
});

test('the detector refuses what cannot be climbed', () => {
  assert.equal(detect(queryFor([WALL(2.4)])).reason, 'too-high');
  assert.equal(detect(queryFor([WALL(0.46)])).reason, 'too-low');
  assert.equal(detect(queryFor([box(-5, 0, -3, 5, 0.9, -0.7)])).reason, 'thick');
  assert.equal(detect(queryFor([WALL(0.9, 0.4, -3)])).reason, 'none');
  // a second wall right behind the first leaves no room to land
  assert.equal(detect(queryFor([WALL(0.9), box(-5, 0, -2.2, 5, 3, -1.6)])).reason, 'no-room');
  // nothing to land on behind the wall (the ground ends there)
  assert.equal(detect(queryFor([WALL(0.9)], box(-30, -1, -1.1, 30, 0, 30))).reason, 'no-landing');
  // off the ground or walking away from it
  assert.equal(detect(queryFor([WALL(0.9)]), { ...BODY, onGround: false }).reason, 'airborne');
  assert.equal(detect(queryFor([WALL(0.9)]), BODY, { vx: 0, vz: 2 }).reason, 'retreat');
  for (const r of [detect(queryFor([WALL(2.4)])), detect(queryFor([WALL(0.9, 0.4, -3)]))]) {
    assert.equal(r.ok, false);
    assert.deepEqual(Object.keys(r), ['ok', 'reason']);
  }
});

test('a running approach reaches further than a standing one', () => {
  const q = queryFor([WALL(0.9, 0.4, -1.0)]);              // 0.66 m from the capsule surface
  assert.equal(detect(q).reason, 'none');
  const p = detect(q, BODY, { vx: 0, vz: -7.6 });
  assert.equal(p.ok, true);
  assert.equal(p.kind, 'vault');
});

test('facingDir follows the game convention', () => {
  close(facingDir(0).z, -1); close(facingDir(0).x, 0);
  close(facingDir(Math.PI / 2).x, -1); close(facingDir(Math.PI / 2).z, 0);
  close(facingDir(Math.PI).z, 1);
});

test('the path stays above the obstacle top while the capsule is over it', () => {
  for (const p of [detect(queryFor([WALL(0.9)])), detect(queryFor([WALL(1.15)]))]) {
    const dFront = p.riseEnd * p.length + p.radius, dBack = dFront + p.thickness;
    let lastD = -1;
    for (let i = 0; i <= 400; i++) {
      const phase = i / 400, pos = vaultPoint(p, phase);
      const d = (pos.x - p.start.x) * p.dirX + (pos.z - p.start.z) * p.dirZ;
      assert.ok(d >= lastD - 1e-9, 'horizontal progress never goes back');
      lastD = d;
      assert.ok(pos.y >= p.start.y - 1e-9, 'never below the start');
      if (d + p.radius > dFront && d - p.radius < dBack) {
        assert.ok(pos.y >= p.start.y + p.top + VAULT.clear - 1e-9, `feet in the obstacle at phase ${phase}`);
      }
      assert.ok(Number.isFinite(pos.x + pos.y + pos.z));
    }
    assert.deepEqual(vaultPoint(p, 1), p.end);
    assert.deepEqual(vaultPoint(p, 0), p.start);
  }
});

test('the reducer plays the move to the validated landing', () => {
  const q = queryFor([WALL(0.9)]), p = detect(q);
  let s = vaultStart(null, p), last = 0, maxDip = 0, maxRoll = 0, maxLow = 0, locked = true;
  assert.equal(s.active, true);
  assert.deepEqual(s.pos, p.start);
  for (let i = 0; i < 2000 && s.active; i++) {
    s = vaultStep(s, { query: q }, 1 / 120);
    assert.ok(s.phase >= last, 'phase only goes forward');
    last = s.phase;
    if (!s.active) break;
    assert.ok(s.phase <= 1);
    locked = locked && s.locks.move && s.locks.jump && s.locks.lean && s.locks.look === VAULT.lockLook;
    maxDip = Math.max(maxDip, s.camDip); maxRoll = Math.max(maxRoll, s.camRoll); maxLow = Math.max(maxLow, s.weaponLow);
    for (const k of ['t', 'phase', 'duration', 'camDip', 'camRoll', 'weaponLow']) assert.ok(Number.isFinite(s[k]), k);
    assert.ok(Number.isFinite(s.pos.x + s.pos.y + s.pos.z));
  }
  assert.equal(locked, true, 'movement, jump and lean are locked for the whole move');
  assert.equal(s.ended, 'done');
  assert.equal(s.active, false);
  assert.equal(s.phase, 1);
  assert.deepEqual(s.pos, p.end, 'ends exactly on the planned landing');
  assert.ok(q.boxFree(p.end.x, p.end.y + VAULT.footEps, p.end.z, p.radius, VAULT.standH), 'and the landing is free');
  assert.ok(maxDip > 0 && maxDip <= VAULT.dip && maxRoll > 0 && maxLow > 0 && maxLow <= 1);
  assert.equal(s.cooldown, VAULT.cooldown);
  assert.equal(s.locks.move, false);
});

test('the duration grows with the height of the obstacle', () => {
  const low = detect(queryFor([WALL(0.6)])), high = detect(queryFor([WALL(1.15)]));
  const mantle = detect(queryFor([box(-5, 0, -6, 5, 1.5, -0.7)]));
  assert.ok(high.duration > low.duration);
  assert.ok(mantle.duration > high.duration);
  close(mantle.duration - high.duration, (VAULT.mantleTime - VAULT.vaultTime) + VAULT.timePerMetre * (mantle.top - high.top), 1e-9);
});

test('a blocked path stops on the last free sample: the move never ends inside geometry', () => {
  const base = queryFor([WALL(0.9)]), p = detect(base);
  let block = false;
  const q = { raycast: base.raycast, boxFree: (x, y, z, r, h) => !block && base.boxFree(x, y, z, r, h) };
  let s = vaultStart(null, p);
  for (let i = 0; i < 30; i++) s = vaultStep(s, { query: q }, DT);
  assert.equal(s.active, true);
  const before = s.pos;
  block = true;
  s = vaultStep(s, { query: q }, DT);
  assert.equal(s.ended, 'blocked');
  assert.equal(s.active, false);
  assert.deepEqual(s.pos, before, 'stays where it was');
  assert.ok(base.boxFree(before.x, before.y + VAULT.footEps, before.z, p.radius, VAULT.bodyH), 'on a free sample');
});

test('cancel stops the move at any time, abort only before the commit phase', () => {
  const q = queryFor([WALL(0.9)]), p = detect(q);
  let s = vaultStart(null, p);
  s = vaultStep(s, { query: q }, DT);
  s = vaultStep(s, { query: q, cancel: true }, DT);
  assert.equal(s.ended, 'cancel');
  assert.equal(s.active, false);

  s = vaultStart(null, p);
  s = vaultStep(s, { query: q }, 0.05);
  assert.ok(s.phase < VAULT.commitPhase);
  s = vaultStep(s, { query: q, abort: true }, 0.05);
  assert.equal(s.ended, 'abort');

  s = vaultStart(null, p);
  for (let i = 0; i < 20 && s.active; i++) s = vaultStep(s, { query: q }, DT);
  assert.ok(s.active && s.phase > VAULT.commitPhase);
  s = vaultStep(s, { query: q, abort: true }, DT);
  assert.equal(s.active, true, 'past the commit phase an abort is ignored');
  assert.equal(s.ended, '');
});

test('the cooldown holds the next move off, and idle frames keep the last position', () => {
  const q = queryFor([WALL(0.9)]), p = detect(q);
  const s = play(p, q);
  assert.equal(s.ended, 'done');
  assert.equal(vaultReady(s), false);
  assert.equal(vaultStart(s, p).ended, 'cooldown');
  let idle = s;
  for (let i = 0; i < Math.ceil(VAULT.cooldown * 60) + 2; i++) idle = vaultStep(idle, { query: q }, DT);
  assert.equal(vaultReady(idle), true);
  assert.deepEqual(idle.pos, p.end);
  assert.equal(idle.active, false);
  assert.equal(vaultReady(createVault()), true);
  assert.equal(vaultReady(null), true);
});

test('the detector and the reducer do not mutate their arguments', () => {
  const q = queryFor([WALL(0.9)]);
  const body = Object.freeze({ ...BODY }), vel = Object.freeze({ vx: 0.3, vz: -2 });
  const plan = detect(q, body, vel);
  const frozen = Object.freeze({
    ...plan, start: Object.freeze({ ...plan.start }), apex: Object.freeze({ ...plan.apex }), end: Object.freeze({ ...plan.end }),
  });
  const state = vaultStart(null, frozen);
  const frozenState = Object.freeze({ ...state, pos: Object.freeze({ ...state.pos }), locks: Object.freeze({ ...state.locks }) });
  const input = Object.freeze({ query: q, cancel: false, abort: false });
  const stateCopy = JSON.stringify(frozenState), inputCopy = JSON.stringify(input), planCopy = JSON.stringify(frozen);
  const out = vaultStep(frozenState, input, DT);
  assert.equal(JSON.stringify(frozenState), stateCopy);
  assert.equal(JSON.stringify(input), inputCopy);
  assert.equal(JSON.stringify(frozen), planCopy);
  assert.notEqual(out, frozenState);
  assert.equal(out.active, true);
  assert.deepEqual(vel, { vx: 0.3, vz: -2 });
});

test('a corrupted state is healed to finite values', () => {
  const q = queryFor([WALL(0.9)]), p = detect(q);
  const bad = { ...vaultStart(null, p), t: NaN, phase: NaN, cooldown: NaN, pos: null, duration: NaN };
  const s = vaultStep(bad, { query: q }, DT);
  for (const k of ['t', 'phase', 'duration', 'camDip', 'camRoll', 'weaponLow', 'cooldown']) {
    assert.ok(Number.isFinite(s[k]), k);
  }
  assert.ok(s.phase >= 0 && s.phase <= 1);
  assert.ok(s.pos && Number.isFinite(s.pos.x + s.pos.y + s.pos.z));
  const idle = vaultStep({ ...createVault(), cooldown: NaN, ended: 7 }, { query: q }, DT);
  assert.equal(idle.cooldown, 0);
  assert.equal(idle.ended, '');
});

test('non-finite and out-of-range input is rejected', () => {
  const q = queryFor([WALL(0.9)]), p = detect(q);
  assert.throws(() => detectVault(null, 0, STILL, q), TypeError);
  assert.throws(() => detectVault({ x: NaN, y: 0, z: 0 }, 0, STILL, q), TypeError);
  assert.throws(() => detectVault({ ...BODY, r: 0 }, 0, STILL, q), RangeError);
  assert.throws(() => detectVault(BODY, NaN, STILL, q), TypeError);
  assert.throws(() => detectVault(BODY, 0, { vx: NaN }, q), TypeError);
  assert.throws(() => detectVault(BODY, 0, STILL, null), TypeError);
  assert.throws(() => detectVault(BODY, 0, STILL, {}), TypeError);
  assert.throws(() => detectVault(BODY, 0, STILL, { boxFree: () => true }), TypeError);
  assert.throws(() => vaultPoint(p, NaN), TypeError);
  assert.throws(() => vaultPoint({ ok: false, reason: 'none' }, 0.5), RangeError);
  assert.throws(() => vaultStart(null, { ok: false, reason: 'none' }), RangeError);
  assert.throws(() => vaultStart(null, { ...p, duration: 0 }), RangeError);
  assert.throws(() => vaultStep(vaultStart(null, p), {}, DT), TypeError);
  assert.throws(() => vaultStep(vaultStart(null, p), { query: {} }, DT), TypeError);
  assert.throws(() => vaultStep(vaultStart(null, p), { query: q }, NaN), TypeError);
  assert.throws(() => vaultStep(vaultStart(null, p), { query: q }, -1), RangeError);
});
