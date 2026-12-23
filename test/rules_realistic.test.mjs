// The realistic preset, item by item: lethality, aim (no cone, visible sway), ballistics (g, drag,
// wind, zero), penetration, eye-tied hit volumes. Numbers come from the shipped tables (src/config_rules.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import '../test/helpers/bot_sim.mjs'; // stubs the embedded assets the game modules pull in
import { Vector3 } from 'three';
const { WEAPONS, PLAYER } = await import('../src/config.js');
const { ROUNDS } = await import('../src/config_ballistics.js');
const { REAL_AIM, REAL_FLIGHT, REAL_PEN } = await import('../src/config_rules.js');
const { matchRules } = await import('../src/rules.js');
const { realDamage, realProfile, trajectory, penetrateReal, sampleQuad, realCoverTag } = await import('../src/ballistics_real.js');
const { realSwayTarget, realSwayStep, createRealSway, realSwayShot } = await import('../src/aim_sway.js');
const { Player } = await import('../src/player.js');
const { Arsenal } = await import('../src/weapons.js');
const { htk, hitDamage, crouchTimeline, stdPen } = await import('../tools/rules-tables.mjs');

const RIFLES = ['ar', 'm4a1', 'ak12', 'qbz191'];
const real = matchRules('realistic');

test('1 lethality: service rifles kill in 2 body hits to 50 m (3 at most at 150 m), any rifle / sniper head hit kills', () => {
  for (const id of RIFLES) {
    assert.equal(htk(hitDamage(WEAPONS[id], 'body', 10, true)), 2, id);
    assert.equal(htk(hitDamage(WEAPONS[id], 'body', 50, true)), 2, id);
    assert.ok(htk(hitDamage(WEAPONS[id], 'body', 150, true)) <= 3, id);
    assert.ok(htk(hitDamage(WEAPONS[id], 'limb', 50, true)) > 2, id + ' limbs stay weaker');
  }
  for (const id of [...RIFLES, 'minigun', 'sniper', 'm82'])
    for (const r of [10, 50, 150, 300]) assert.equal(htk(hitDamage(WEAPONS[id], 'head', r, true)), 1, id + ' head at ' + r);
  // pistols and SMGs: deadlier than standard, still weaker than a rifle
  for (const id of ['mp7', 'revolver']) {
    assert.ok(htk(hitDamage(WEAPONS[id], 'body', 10, true)) <= htk(hitDamage(WEAPONS[id], 'body', 10, false)), id);
    assert.ok(htk(hitDamage(WEAPONS[id], 'body', 50, true)) >= 2, id);
  }
  // weapons without a realistic row keep their standard table
  assert.equal(realDamage(WEAPONS.knife), WEAPONS.knife);
});

test('1 no health regeneration: hp only changes through damage and respawn', async () => {
  const fs = await import('node:fs');
  for (const f of ['player.js', 'bot.js', 'hits.js', 'mode_tdm_life.js', 'combat_response.js']) {
    const s = fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /hp\s*\+=|hp\s*=\s*Math\.min\([^)]*hp\s*\+|regen/i, f);
  }
});

test('3 aim: no random cone, and the sweep grows with movement, air, fire and fatigue and settles when still / crouched', () => {
  const ars = Object.create(Arsenal.prototype);
  ars.game = { matchRules: real };
  assert.equal(ars.spread({}), 0);
  const T = (o, heat) => realSwayTarget(REAL_AIM, { ads: 0, speed: 0, stamina: 1, ...o }, heat);
  assert.ok(T({ crouched: true }) < T({}));
  assert.ok(T({}) < T({ speed: 2 }) && T({ speed: 2 }) < T({ speed: 5 }));
  assert.ok(T({ speed: 5 }) < T({ speed: 5, airborne: true }));
  assert.ok(T({}) < T({ stamina: 0.2 }));
  assert.ok(T({}) < T({}, 1));
  assert.ok(T({ ads: 1 }) < T({}) / 10, 'aimed is far steadier than the hip');
  // hip at 10 m stays on a torso (0.225 m half width); at 40 m it does not, aimed still does
  assert.ok(Math.tan(T({}) / 1000) * 10 < 0.225);
  assert.ok(Math.tan(T({}) / 1000) * 40 > 0.225);
  assert.ok(Math.tan(T({ ads: 1 }) / 1000) * 40 < 0.05);
  // it settles: after standing still the amplitude converges to the rested target; firing heats it up again
  const s = createRealSway(0.3);
  for (let i = 0; i < 120; i++) realSwayStep(REAL_AIM, s, { ads: 0, speed: 5, stamina: 1 }, 1 / 60);
  const moving = s.amp;
  for (let i = 0; i < 600; i++) realSwayStep(REAL_AIM, s, { ads: 0, speed: 0, crouched: true, stamina: 1 }, 1 / 60);
  assert.ok(s.amp < moving / 2 && Math.abs(s.amp - T({ crouched: true })) < 0.05);
  for (let i = 0; i < 6; i++) realSwayShot(REAL_AIM, s);
  assert.ok(s.heat <= REAL_AIM.heatMax + 1e-12 && s.heat > 1);
  assert.ok(Math.hypot(s.x, s.y) <= s.amp * Math.hypot(1, REAL_AIM.bob) + 1e-9);
});

test('3 aim: the player\'s shot leaves along the weapon (hip) or the sight (aimed), with no extra random draw', () => {
  const p = new Player({ matchRules: real, time: 0 });
  p.body.onGround = true; p.ads = 0;
  const saved = Math.random; let draws = 0; Math.random = () => { draws++; return 0.5; };
  try { for (let i = 0; i < 90; i++) p._sway(1 / 60); } finally { Math.random = saved; }
  assert.equal(draws, 0);
  assert.ok(p.hipY !== 0 || p.hipP !== 0);
  assert.ok(p.swayY === 0 && p.swayP === 0, 'from the hip the camera does not move');
  const d = p.aimDir(new Vector3());
  assert.ok(Math.abs(Math.atan2(-d.x, -d.z) - p.hipY) < 1e-9, 'yaw error is exactly the weapon offset');
  const std = new Player({ time: 0 }); std._sway(1 / 60);
  assert.equal(std.hipY, 0); assert.equal(std.hipP, 0);
});

test('4 ballistics: every round falls at 9.81, drag is quadratic in airspeed, wind drifts it, each weapon is zeroed', () => {
  const calibres = [...new Set(Object.values(ROUNDS).map((r) => r.calibre))];
  for (const c of calibres) {
    const q = realProfile(c);
    assert.ok(q.k > 0 && Number.isFinite(q.zeroAngle) && q.zeroAngle > 0, c);
    const z = trajectory(q, q.zero);
    assert.ok(Math.abs(z.drop) < 0.005, c + ' hits the sight line at its zero, drop ' + z.drop);
    // flat fire, no gravity: v(x) = v0 e^(-k x) exactly (quadratic drag); the RK4 step must match it
    const s = { x: 0, y: 0, z: 0, vx: q.muzzleVel, vy: 0, vz: 0, k: q.k, gravity: 0, windX: 0, windZ: 0, v0: q.muzzleVel }, out = {};
    for (let i = 0; i < 60; i++) sampleQuad(s, 1 / 240, s); // the game's sub-step
    const x = s.x, v = Math.hypot(s.vx, s.vy, s.vz);
    assert.ok(Math.abs(v - q.muzzleVel * Math.exp(-q.k * x)) / v < 1e-6, c + ' drag law');
    const g = { x: 0, y: 0, z: 0, vx: 100, vy: 0, vz: 0, windX: 0, windZ: 0, v0: 100, gravity: REAL_FLIGHT.gravity, k: 0 }; sampleQuad(g, 0.5, out);
    assert.ok(Math.abs(out.y + 0.5 * 9.81 * 0.25) < 1e-9, c + ' free fall');
    const calm = trajectory(q, 200), windy = trajectory(q, 200, { wind: [0, 5] });
    assert.ok(Math.abs(calm.drift) < 1e-9 && windy.drift > 0.02, c + ' wind drift');
  }
  assert.equal(REAL_FLIGHT.gravity, 9.81);
  // a heavier bullet holds its speed: the .338 and .50 arrive faster at 300 m than 5.56, the pistol falls far
  assert.ok(trajectory(realProfile('.338'), 300).t < trajectory(realProfile('5.56'), 300).t);
  assert.ok(trajectory(realProfile('pistol'), 200).drop > 1);
});

test('5 penetration: rifles pierce thin brick and block, not thick concrete or steel; pistols stop; energy falls in proportion', () => {
  for (const c of ['5.56', '5.45', '5.8', '7.62']) {
    assert.ok(penetrateReal(c, 'brick', 0.24, 1).pass, c + ' brick wall');
    assert.ok(penetrateReal(c, 'concrete', 0.20, 1).pass, c + ' block');
    assert.ok(!penetrateReal(c, 'concrete', 0.5, 1).pass, c + ' core wall');
    assert.ok(!penetrateReal(c, 'steel plate', 0.01, 1).pass, c + ' steel plate');
  }
  assert.ok(!penetrateReal('5.56', 'concrete', 0.4, 1).pass, '5.56 thick concrete');
  for (const c of ['pistol', 'smg', '12-gauge pellet']) assert.ok(!penetrateReal(c, 'brick', 0.115, 1).pass, c);
  const a = penetrateReal('7.62', 'concrete', 0.1, 1), b = penetrateReal('7.62', 'concrete', 0.2, 1);
  assert.ok(Math.abs((1 - a.ratio) * 2 - (1 - b.ratio)) < 1e-9, 'energy lost in proportion to the path');
  const slow = penetrateReal('7.62', 'concrete', 0.2, 0.7);
  assert.ok(slow.ratio < b.ratio, 'a slowed round has less left');
  assert.equal(REAL_PEN.factor['steel plate'], Infinity);
  // standard is untouched: concrete stops every round
  assert.equal(stdPen('7.62', 'concrete', 0.24), 0);
  // map surfaces map onto the table
  assert.equal(realCoverTag({ surface: 'concrete', material: 'concrete', size: [4, 3, 0.24] }), 'concrete');
});

test('6 hit volumes follow the eye\'s crouch curve in realistic; standard keeps the collider', () => {
  const g = { time: 0 }, p = new Player(g);
  p.crouching = true; p.body.h = PLAYER.crouchHeight; p.crouchT = 1; p.eyeCrouch = 0.2;
  assert.equal(p.hitH(), PLAYER.crouchHeight);
  g.matchRules = real;
  const h = p.hitH();
  assert.ok(h > PLAYER.crouchHeight && h < PLAYER.height, 'mid-crouch the head is still high');
  assert.equal(p.hitCrouch(), 0.2);
  const down = crouchTimeline(true, 'real'), up = crouchTimeline(false, 'real');
  assert.ok(down.window > 0 && down.window < 0.2, 'crouch: the head sinks just after the eye ' + down.window);
  assert.ok(up.window < 0 && up.window > -0.1, 'stand: the head rises just before the eye ' + up.window);
  const local = crouchTimeline(false, 'local');
  assert.ok(local.window < up.window, 'standard exposes the head earlier on standing up');
});
