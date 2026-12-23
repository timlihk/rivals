// Pure rules of bots against enemy drones (no THREE / DOM / game): who hunts at all, when a drone is noticed or
// heard, what comes first, which weapon and range, how many bots of a team take one drone, and the aim error.
// Numbers: src/config_bot_dronehunt.js (cfg); the soldier perception it mirrors: src/bot_perception.js.
import { viewMul } from './bot_perception.js';

const DEG = Math.PI / 180;

// The behaviour is on, and this difficulty level has a row that engages.
export function huntOn(cfg, D) {
  const row = cfg.levels[D && D.label];
  return !!(cfg.enabled && row && row.engage);
}

// Angle (deg) between the view of (yaw, pitch) and the direction (dx, dy, dz). Yaw 0 looks along -z, as the bots.
export function viewAngleDeg(yaw, pitch, dx, dy, dz) {
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 1e-9) return 0;
  const cp = Math.cos(pitch);
  const dot = (-Math.sin(yaw) * cp * dx + Math.sin(pitch) * dy - Math.cos(yaw) * cp * dz) / len;
  return Math.acos(Math.max(-1, Math.min(1, dot))) / DEG;
}

// Seconds of continuous sight a bot needs to notice a drone: the soldier rule of src/bot_perception.js
// noticeTime (the same cone, the same alert and motion factors, the same lighting multiplier), with the distance
// term scaled for a small target and a flat extra factor. dist: true distance (the range cut); visDist: the
// weather's perceived distance (src/weather.js visDist).
export function droneNoticeTime(D, A, cfg, angleDeg, dist, visDist, moving, alert, lightMul = 1) {
  const vm = viewMul(angleDeg, D);
  if (vm === Infinity || !(dist <= cfg.sightRange)) return Infinity;
  let t = D.notice * (1 + visDist * cfg.sizeMul / D.noticeDist) * vm * lightMul * cfg.noticeMul;
  if (moving) t *= A.movingMul;
  if (alert) t *= A.alertMul;
  return t;
}

const HEAR = { rotor: 'rotorHear', shot: 'shotHear', drop: 'dropHear' };

// Is a drone sound of this kind heard at dist? hearMul: the bot's hearing times the weather's.
export function droneHeard(cfg, kind, dist, hearMul) {
  const key = HEAR[kind];
  return !!key && dist < cfg[key] * hearMul;
}

// A visible enemy soldier, or one in view less than soldierGrace s ago, comes before any drone.
export function soldierFirst(cfg, visible, sinceSoldier) {
  return visible || sinceSoldier < cfg.soldierGrace;
}

// The weapon in hand fires bullets (the drone is hit by the ray of the shared ballistics; a blade, a flame, an
// arc or a launched projectile is not a way to shoot one down).
export function droneWeapon(def) {
  return !!def && !def.melee && !def.flame && !def.arc && !def.projectile && !def.speed;
}

// Inside the sensible range of weapon id: its preferred fighting range times rangeMul, capped at maxRange.
export function droneRange(cfg, id, dist, ranges) {
  const pref = ranges[id] || 14;
  return dist >= cfg.minRange && dist <= Math.min(cfg.maxRange, pref * cfg.rangeMul);
}

// Engagement claims of one team on one drone: [{ id, until }]. Returns { ok, list }: ok when botId holds or got a
// place; list is a new array (the input is never changed; a refusal returns the input itself).
export function claimDrone(list, botId, now, cap, hold) {
  const live = list.filter((c) => c.until > now && c.id !== botId);
  if (live.length >= cap) return { ok: false, list };
  return { ok: true, list: [...live, { id: botId, until: now + hold }] };
}

// Crossing speed (rad/s) of a target moving at (vx, vy, vz) seen along (dx, dy, dz).
export function angularSpeed(vx, vy, vz, dx, dy, dz) {
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-6) return 0;
  const cx = vy * dz - vz * dy, cy = vz * dx - vx * dz, cz = vx * dy - vy * dx;
  return Math.sqrt(cx * cx + cy * cy + cz * cz) / (d * d);
}

// Standard deviation (rad) of the aim error at a drone. o: { dist, angSpeed, ownSpeed, settleT, suppression }.
export function droneSigma(D, A, cfg, o) {
  const row = cfg.levels[D.label];
  if (!row) return Infinity;
  const settle = 1 + (D.settle - 1) * Math.exp(-o.settleT / A.settleTau);
  const far = 1 + Math.max(0, o.dist - cfg.distStart) * cfg.distPerM;
  return Math.hypot(row.sigmaDeg * DEG, o.angSpeed * row.trackLag) * (1 + o.ownSpeed * cfg.moveErr) * settle * far *
    (1 + o.suppression * (D.suppressK || 0));
}

// How close (rad) the view must be to the wanted aim before the trigger: the drone's angular size plus slack.
export function fireWindow(cfg, radius, dist) {
  return Math.atan2(radius, Math.max(0.5, dist)) + cfg.fireSlack * DEG;
}
