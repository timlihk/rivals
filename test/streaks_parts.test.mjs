// Air strike geometry, sentry brain, supply crate rules and the wire (src/streaks_{strike,turret,crate,wire}.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { STRIKE, SENTRY, CRATE, STREAK_NET } from '../src/config_streaks.js';
import { shellPoints, shellAt, lastShellAt, inDanger, fleePoint, lineDist, callInRange, hitPlausible, strikeOver, fallDir } from '../src/streaks_strike.js';
import { createTurret, stepTurret, inArc, rayTurret, hurtTurret, shotDir } from '../src/streaks_turret.js';
import { createCrate, ageCrate, canTake, take, landed, crateExpired, dropOffset, fallTime, emptied } from '../src/streaks_crate.js';
import { encodeKs, cleanKs } from '../src/streaks_wire.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('strike: shells on a line along the facing, centred, spaced, timed', () => {
  const s = { x: 10, z: -4, yaw: 0, t0: 1000 };
  const pts = shellPoints(s);
  assert.equal(pts.length, STRIKE.shells);
  const mid = pts[(STRIKE.shells - 1) / 2];
  close(mid.x, 10); close(mid.z, -4);
  close(pts[1].z - pts[0].z, -STRIKE.spacing); // yaw 0 faces -z
  assert.equal(shellAt(s, 0), 1000 + STRIKE.warn * 1000);
  close(lastShellAt(s) - shellAt(s, 0), (STRIKE.shells - 1) * STRIKE.gap * 1000);
  assert.ok(!strikeOver(s, lastShellAt(s) + 1) && strikeOver(s, lastShellAt(s) + STRIKE.sendWindow * 1000 + 1));
  const f = fallDir(s);
  close(Math.hypot(f.x, f.y, f.z), 1); assert.ok(f.y < -0.9);
});

test('strike: danger area, flee point outside it, plausibility of a reported hit', () => {
  const s = { x: 0, z: 0, yaw: Math.PI / 2, t0: 0 };
  assert.ok(inDanger(s, 0, 2) && inDanger(s, 9, 0) && !inDanger(s, 0, 20));
  const p = fleePoint(s, 1, 1);
  assert.ok(!inDanger(s, p.x, p.z), JSON.stringify(p));
  close(lineDist(s, 0, 3), 3);
  assert.ok(hitPlausible(s, 0, 4, shellAt(s, 1)));
  assert.ok(!hitPlausible(s, 0, 30, shellAt(s, 1)));
  assert.ok(!hitPlausible(s, 0, 1, 0)); // before the first shell
  assert.ok(callInRange({ x: 0, y: 1.6, z: 0 }, { x: 50, y: 0, z: 0 }));
  assert.ok(!callInRange({ x: 0, y: 1.6, z: 0 }, { x: STRIKE.range + 5, y: 0, z: 0 }));
});

const rng = (() => { let x = 7; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();
const env = (targets, sees = () => true, time = 0) => ({ targets, sees, rng, time });

test('sentry: waits its reaction time, turns, then fires bursts; never through a wall', () => {
  let s = createTurret({ id: 1, owner: 1, team: 0, x: 0, y: 0, z: 0, yaw: 0 });
  const foe = { id: 200, x: 0, y: 1.3, z: -12, vx: 0, vz: 0 };
  let r = stepTurret(s, 0.05, env([foe]));
  assert.equal(r.spotted, true); assert.equal(r.state.tgt, 200); assert.equal(r.shots.length, 0);
  s = r.state;
  let t = 0.05, first = null, shots = 0;
  while (t < 3) { r = stepTurret(s, 0.05, env([foe])); s = r.state; t += 0.05; if (r.shots.length && first === null) first = t; shots += r.shots.length; }
  assert.ok(first >= SENTRY.react, 'first round at ' + first);
  const rate = shots / (3 - first);
  assert.ok(rate < 1 / SENTRY.interval, 'bursts with pauses: ' + rate);
  let w = createTurret({ id: 2, owner: 1, team: 0, x: 0, y: 0, z: 0, yaw: 0 });
  for (let i = 0; i < 40; i++) { const q = stepTurret(w, 0.05, env([foe], () => false)); w = q.state; assert.equal(q.shots.length, 0); }
  assert.equal(w.tgt, 0);
});

test('sentry: ignores targets behind it and out of range; times out; breaks at 0 hp', () => {
  const s = createTurret({ id: 1, owner: 1, team: 0, x: 0, y: 0, z: 0, yaw: 0 });
  assert.ok(!inArc(s, { x: 0, y: 1, z: 10 }));
  assert.ok(!inArc(s, { x: 0, y: 1, z: -(SENTRY.range + 2) }));
  assert.ok(inArc(s, { x: 3, y: 1, z: -10 }));
  assert.equal(stepTurret({ ...s, left: 0.01 }, 0.05, env([])).dead, 'time');
  assert.equal(stepTurret(hurtTurret(s, SENTRY.hp + 50), 0.05, env([])).dead, 'broken');
  assert.equal(hurtTurret(s, -5).hp, SENTRY.hp);
  assert.throws(() => stepTurret(s, NaN, env([])));
});

test('sentry: fires on at the next target when its first one dies or hides; lives its full life, no less', () => {
  const first = { id: 200, x: 0, y: 1.3, z: -8, vx: 0, vz: 0 }, next = { id: 201, x: 4, y: 1.3, z: -14, vx: 0, vz: 0 };
  const run = (s, secs, targets, sees) => { let shots = 0; for (let t = 0; t < secs; t += 0.05) { const r = stepTurret(s, 0.05, env(targets, sees)); s = r.state; shots += r.shots.length; } return { s, shots }; };
  let { s } = run(createTurret({ id: 1, owner: 1, team: 0, x: 0, y: 0, z: 0, yaw: 0 }), 1, [first, next]);
  assert.equal(s.tgt, 200, 'the nearer one first');
  let r = run(s, 2, [next]); // the first one died (a dead or spawn-protected soldier is not in the targets)
  assert.equal(r.s.tgt, 201); assert.ok(r.shots > 0, 'fires at the next one');
  ({ s } = run(createTurret({ id: 1, owner: 1, team: 0, x: 0, y: 0, z: 0, yaw: 0 }), 1, [first, next]));
  r = run(s, SENTRY.lostAfter + 2, [first, next], (id) => id !== 200); // the first one goes behind cover
  assert.equal(r.s.tgt, 201); assert.ok(r.shots > 0, 'fires at the one it still sees');
  let w = createTurret({ id: 1, owner: 1, team: 0, x: 0, y: 0, z: 0, yaw: 0 }), lived = 0, dead = null;
  while (!dead && lived < SENTRY.life + 5) { const q = stepTurret(w, 0.1, env([first])); w = q.state; dead = q.dead; if (!dead) lived += 0.1; }
  assert.equal(dead, 'time');
  assert.ok(lived >= SENTRY.life - 0.11, `lived ${lived} s of ${SENTRY.life}`);
});

test('sentry: its hit sphere, and the spread cone', () => {
  const s = createTurret({ id: 1, owner: 1, team: 0, x: 0, y: 0, z: -10, yaw: 0 });
  const t = rayTurret(s, 0, SENTRY.sphereY, 0, 0, 0, -1, 50);
  close(t, 10 - SENTRY.radius);
  assert.equal(rayTurret(s, 0, 5, 0, 0, 0, -1, 50), null);
  assert.equal(rayTurret(s, 0, SENTRY.sphereY, 0, 0, 0, -1, 5), null);
  for (let i = 0; i < 50; i++) {
    const d = shotDir(0, 0, 0, rng);
    close(Math.hypot(d.x, d.y, d.z), 1, 1e-9);
    assert.ok(Math.acos(-d.z) <= (SENTRY.spread + 1e-6) * Math.PI / 180);
  }
});

test('crate: falls, then each team-mate once, enemies never, then it expires', () => {
  let c = createCrate({ id: 1, owner: 1, team: 0, x: 0, y: 0, z: 0 });
  const mate = { id: 2, team: 0, x: 0.5, y: 0, z: 0 }, foe = { id: 200, team: 1, x: 0, y: 0, z: 0 };
  assert.equal(dropOffset(c), CRATE.dropHeight);
  assert.ok(!canTake(c, mate));
  c = ageCrate(c, fallTime() + 0.01);
  assert.ok(landed(c) && dropOffset(c) === 0);
  assert.ok(canTake(c, mate)); assert.ok(!canTake(c, foe));
  assert.ok(!canTake(c, { ...mate, x: CRATE.useRadius + 1 }));
  assert.ok(canTake(c, { ...mate, x: CRATE.useRadius + 1 }, CRATE.hostSlack));
  const c2 = take(c, 2);
  assert.ok(!canTake(c2, mate) && c.used.length === 0);
  assert.ok(emptied(c2, [2]) && !emptied(c2, [2, 3]) && !emptied(c2, []));
  assert.ok(crateExpired(ageCrate(c, CRATE.life + 1)));
});

function sample() {
  return {
    seq: 4, rows: { 1: { n: 3, t3: true, t5: false }, 200: { n: 0, t3: false, t5: true } },
    turrets: [{ ...createTurret({ id: 3, owner: 1, team: 0, x: 1.234, y: 0.5, z: -7.891, yaw: 0.3 }), tgt: 200, firing: true, spot: 2 }],
    crates: [{ ...createCrate({ id: 4, owner: 200, team: 1, x: 5, y: 0, z: 5 }), age: 3.33, used: [200, 201] }],
    strikes: [{ id: 5, owner: 1, team: 0, x: 10, y: 2, z: 12, yaw: -1.2, t0: 123456.7 }],
  };
}

test('wire: round trip keeps every field (rounded)', () => {
  const d = cleanKs(JSON.parse(JSON.stringify(encodeKs(sample()))));
  assert.ok(d);
  assert.deepEqual(d.p, [{ id: 1, n: 3, t3: true, t5: false }, { id: 200, n: 0, t3: false, t5: true }]);
  assert.equal(d.t[0].x, 1.23); assert.equal(d.t[0].tgt, 200); assert.equal(d.t[0].firing, true);
  assert.deepEqual(d.c[0].used, [200, 201]); assert.equal(d.c[0].age, 3.3);
  assert.equal(d.a[0].t0, 123457);
});

test('wire: hostile snapshots are null', () => {
  const ok = encodeKs(sample());
  const bad = [
    null, [], { ...ok, q: -1 }, { ...ok, p: 'x' }, { ...ok, p: [[1, 3]] }, { ...ok, p: [[0, 1, 0]] },
    { ...ok, p: Array.from({ length: STREAK_NET.maxPlayers + 1 }, (_, i) => [i + 1, 0, 0]) },
    { ...ok, t: [[...ok.t[0].slice(0, 9), SENTRY.hp + 1, ...ok.t[0].slice(10)]] },
    { ...ok, t: [[...ok.t[0].slice(0, 3), NaN, ...ok.t[0].slice(4)]] },
    { ...ok, c: [[...ok.c[0].slice(0, 7), [1, 2, 'x']]] },
    { ...ok, a: [[1, 1, 2, 0, 0, 0, 0, 0]] },
    { ...ok, a: [[1, 1, 0, 1e9, 0, 0, 0, 0]] },
    { ...ok, a: [[1, 1, 0, 0, 0, 0, 0]] },
  ];
  for (const b of bad) assert.equal(cleanKs(b), null, JSON.stringify(b));
});
