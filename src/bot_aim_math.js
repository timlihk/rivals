// Pure aiming and firing maths for the AI (no THREE / DOM): spring-damper view tracking with lag and
// overshoot, target lead for travelling bullets, aim error, burst sizing.
import { timeOfFlight, dropAtRange } from './ballistics_flight.js';
import { ROUNDS } from './config_ballistics.js';
import { dropAt } from './arc_math.js';

const DEG = Math.PI / 180;
const SUB = 1 / 120; // s, longest integration sub-step (keeps the spring stable at low frame rates)

// One axis of a damped spring: s = { a: angle, v: angular velocity }. err = wanted - a (already wrapped
// for yaw). w = natural frequency (1/s), zeta = damping ratio (< 1 overshoots), maxVel in rad/s.
export function springAxis(s, err, w, zeta, maxVel, dt) {
  const n = Math.max(1, Math.ceil(dt / SUB)), h = dt / n;
  let e = err;
  for (let i = 0; i < n; i++) {
    s.v += (w * w * e - 2 * zeta * w * s.v) * h;
    if (s.v > maxVel) s.v = maxVel; else if (s.v < -maxVel) s.v = -maxVel;
    const da = s.v * h;
    s.a += da; e -= da;
  }
  return s;
}

// Where to aim so a bullet meets a target moving at (vx, vz) dist metres away. skill 0..1 is how much
// of the perfect lead and drop compensation the bot applies. Writes out {x, y, z}; returns flight time.
// Projectile weapons (def.speed) fly straight at def.speed and drop under def.gravity; for the low arcs
// of the crossbow and the 40 mm launcher the flat-fire drop is within a few tenths of a degree of the
// exact lob angle (see arc_math.js), well inside the bot's own aim error.
export function leadPoint(out, px, py, pz, vx, vz, dist, def, skill, gravity) {
  let t = 0, drop = 0;
  if (def.muzzleVel) {
    const p = ROUNDS[def.id] || def;
    t = timeOfFlight(dist, p.muzzleVel, p.dragRate) ?? 0;
    drop = dropAtRange(dist, p.muzzleVel, p.dragRate, p.gravity ?? gravity) ?? 0;
  }
  else if (def.speed) { t = dist / def.speed; drop = dropAt(dist, def.speed, def.gravity || 0); }
  out.x = px + vx * t * skill;
  out.y = py + drop * skill;
  out.z = pz + vz * t * skill;
  return t;
}

// Standard deviation (rad) of the aim error. Grows with how fast the target crosses the view (rad/s),
// the bot's own speed (m/s), incoming fire (suppression 0..1+), while the aim has not settled on a
// freshly acquired target (settleT s), distance beyond distErrStart, and shots inside an auto burst.
export function aimSigma(D, A, angSpeed, ownSpeed, settleT, suppression, dist = 0, burstShot = 0, T = null) {
  const settle = 1 + (D.settle - 1) * Math.exp(-settleT / A.settleTau);
  const dStart = T ? T.distErrStart : 12, dPerM = T ? T.distErrPerM : 0.009;
  const distMul = dist > dStart ? 1 + (dist - dStart) * dPerM : 1;
  const burstMul = burstShot > 0 ? 1 + Math.min(burstShot, 12) * (T ? T.burstBloom : 0.06) : 1;
  return D.aimSigma * DEG * (1 + angSpeed * A.angSpeedErr) * (1 + ownSpeed * A.moveErr) * settle *
    (1 + suppression * D.suppressK) * distMul * burstMul;
}

// Effective recoil multiplier inside a burst: human recoil control degrades as the burst continues.
export function recoilFatigue(burstShot, recoilCtrl, fatigueRate = 0.14) {
  const base = Math.max(0.08, 1 - recoilCtrl);
  return Math.min(1.4, base * (1 + Math.min(burstShot, 10) * fatigueRate));
}

// Rounds in the next burst: single taps at long range, longer bursts close, tailored by weapon class.
export function burstSize(dist, def, D, rnd) {
  if (!def.auto) return 1;
  let lo, hi;
  if (dist > 35) return Math.round(1 + rnd()); // deliberate taps or pairs, including on Elite
  else if (dist > 20) { lo = 2; hi = 4; }
  else if (dist > 8) { lo = 3; hi = 6; }
  else { lo = 5; hi = 10; }
  const wMul = def.id === 'plasma' ? 1.15 : 1;
  const n = Math.round((lo + rnd() * (hi - lo)) * D.burstMul * wMul);
  return Math.max(1, n);
}

// Semi-auto shot cadence (s): faster up close, more deliberate at long range and on easier levels.
export function semiCadence(dist, def, D, rnd) {
  const rangeK = 1 + Math.min(1, Math.max(0, dist - 8) / 40) * 0.35;
  const diffK = D.simple ? 1.25 : 1;
  const paced = (1.1 + rnd() * 0.45) * rangeK * diffK;
  return def.interval * (1 + (paced - 1) * (D.triggerDelay ?? 1));
}

// Aim-punch angular velocity impulse (rad/s) when the bot takes a hit.
export function aimPunch(deg, recoilCtrl, rnd, out) {
  const k = deg * DEG * (1 - recoilCtrl * 0.45);
  out.dp = (0.4 + rnd() * 0.6) * k * 4.5;
  out.dy = (rnd() * 2 - 1) * k * 4.0;
  return out;
}

// Pause (s) between bursts: longer at range, where the aim has to settle again.
export function burstPause(dist, D, rnd) {
  const p = D.burstPause[0] + rnd() * (D.burstPause[1] - D.burstPause[0]);
  return p * (1 + Math.min(1, dist / 40) * 0.6);
}

// Angular size (rad) of a target of half-width w at distance d: the bot only pulls the trigger when its
// aim is within this (plus some slack) of the point it wants.
export function fireTolerance(w, dist, slackDeg) {
  return Math.atan2(w, Math.max(0.5, dist)) + slackDeg * DEG;
}
