// Sentry turret brain (pure: no THREE, no DOM). The host steps it; the line-of-sight test and the targets come in.
//   state { id, owner, team, x, y, z, yaw (facing), aim, pitch, hp, left, tgt, seen, lost, cd, burst, spot, firing }
//   stepTurret(s, dt, env) -> { state, shots: [{ x, y, z }] (unit directions), spotted, dead: null | 'time' | 'broken' }
//   env: { time, targets: [{ id, x, y, z, vx, vz }] (hostile chests in range order not needed), sees(id) -> bool,
//          rng() -> [0, 1) }
// Yaw convention of src/player.js: forward is (-sin yaw, -cos yaw).
import { SENTRY } from './config_streaks.js';

const DEG = Math.PI / 180;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createTurret({ id, owner, team, x, y, z, yaw }) {
  return { id, owner, team, x, y, z, yaw, aim: yaw, pitch: 0, hp: SENTRY.hp, left: SENTRY.life,
    tgt: 0, seen: 0, lost: 0, cd: 0, burst: SENTRY.burst, spot: 0, firing: false };
}

export const sensor = (s) => ({ x: s.x, y: s.y + SENTRY.head, z: s.z });
export const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

// is a point inside the watched arc and the range (from the sensor)?
export function inArc(s, p) {
  const e = sensor(s), dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, p.y - e.y, dz);
  return d <= SENTRY.range && Math.abs(wrap(yawTo(dx, dz) - s.yaw)) <= SENTRY.arc * DEG;
}

function pick(s, env) {
  const e = sensor(s);
  let best = null, bd = Infinity;
  for (const t of env.targets) {
    if (!inArc(s, t) || !env.sees(t.id)) continue;
    const d = Math.hypot(t.x - e.x, t.y - e.y, t.z - e.z);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

function turn(cur, want, max) {
  const d = wrap(want - cur);
  return cur + Math.max(-max, Math.min(max, d));
}

function clampArc(s, a) {
  const d = wrap(a - s.yaw), lim = SENTRY.arc * DEG;
  return s.yaw + Math.max(-lim, Math.min(lim, d));
}

// one round's direction: the gun's line plus a random cone (wider on a moving target)
export function shotDir(aim, pitch, speed, rng) {
  const cone = (SENTRY.spread + SENTRY.moveSpread * speed) * DEG;
  const r = cone * Math.sqrt(rng()), a = rng() * Math.PI * 2;
  const yw = aim + Math.cos(a) * r, pt = pitch + Math.sin(a) * r;
  const c = Math.cos(pt);
  return { x: -Math.sin(yw) * c, y: Math.sin(pt), z: -Math.cos(yw) * c };
}

function track(s, t, dt) {
  const e = sensor(s), dx = t.x - e.x, dz = t.z - e.z;
  const want = clampArc(s, yawTo(dx, dz));
  const aim = turn(s.aim, want, SENTRY.turnRate * DEG * dt);
  const pitch = Math.atan2(t.y - e.y, Math.hypot(dx, dz));
  return { aim, pitch, err: Math.abs(wrap(want - aim)) };
}

export function stepTurret(s, dt, env) {
  if (!(dt >= 0) || !Number.isFinite(dt)) throw new Error('stepTurret: bad dt');
  const left = s.left - dt;
  if (s.hp <= 0) return { state: { ...s, left, firing: false }, shots: [], spotted: false, dead: 'broken' };
  if (left <= 0) return { state: { ...s, left: 0, firing: false }, shots: [], spotted: false, dead: 'time' };
  let { tgt, seen, lost, spot } = s, spotted = false;
  let t = tgt ? env.targets.find((c) => c.id === tgt) : null;
  if (t && inArc(s, t) && env.sees(t.id)) lost = 0;
  else if (t) { lost += dt; if (lost > SENTRY.lostAfter) t = null; }
  if (!t) {
    const n = pick(s, env);
    if (n) { t = n; seen = 0; lost = 0; spot += 1; spotted = true; }
    else { tgt = 0; seen = 0; lost = 0; }
  }
  const cd = Math.max(0, s.cd - dt);
  if (!t) {
    const aim = turn(s.aim, s.yaw + Math.sin((env.time || 0) * SENTRY.scanRate) * SENTRY.arc * DEG * 0.6, SENTRY.turnRate * DEG * dt);
    return { state: { ...s, left, tgt: 0, seen: 0, lost: 0, cd, aim, pitch: 0, firing: false }, shots: [], spotted: false, dead: null };
  }
  tgt = t.id;
  const visible = lost === 0;
  seen = visible ? seen + dt : seen;
  const { aim, pitch, err } = track(s, t, dt);
  const shots = [];
  let burst = s.burst, cool = cd;
  const ready = visible && seen >= SENTRY.react && err <= SENTRY.aimTol * DEG;
  if (ready && cool <= 0) {
    shots.push(shotDir(aim, pitch, Math.hypot(t.vx || 0, t.vz || 0), env.rng));
    burst -= 1;
    cool = burst > 0 ? SENTRY.interval : SENTRY.burstPause;
    if (burst <= 0) burst = SENTRY.burst;
  }
  return { state: { ...s, left, tgt, seen, lost, spot, cd: cool, burst, aim, pitch, firing: ready }, shots, spotted, dead: null };
}

// a hit on the turret: the new state (hp never below 0)
export const hurtTurret = (s, dmg) => ({ ...s, hp: Math.max(0, s.hp - Math.max(0, dmg)) });

// the nearest point of a ray on the turret's hit sphere, or null (o: origin, d: unit direction)
export function rayTurret(s, ox, oy, oz, dx, dy, dz, maxT) {
  const cx = s.x - ox, cy = s.y + SENTRY.sphereY - oy, cz = s.z - oz;
  const b = cx * dx + cy * dy + cz * dz, c = cx * cx + cy * cy + cz * cz - SENTRY.radius * SENTRY.radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = b - Math.sqrt(disc);
  return t >= 0 && t <= maxT ? t : null;
}
