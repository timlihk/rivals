// Pure slide state machine and maths (no THREE / DOM), shared by the player (src/player_slide.js) and the
// AI (src/bot_slide.js). A slide starts from a sprint with a speed boost along the movement direction,
// then loses speed to friction; a ramp adds braking uphill and takes it away downhill (grade = rise / run,
// positive uphill). It ends below cfg.endSpeed, after cfg.maxTime, after cfg.airGrace s off the ground,
// head-on into a wall, or on a slide-jump. Each slide costs stamina and starts a cooldown.

export function createSlide() {
  return { active: false, t: 0, speed: 0, dx: 0, dz: -1, grade: 0, air: 0, cooldown: 0, ended: '' };
}

export function resetSlide(s) {
  s.active = false; s.t = 0; s.speed = 0; s.grade = 0; s.air = 0; s.cooldown = 0; s.ended = '';
  return s;
}

// c: { sprinting, onGround, speed (m/s ground speed), stamina (value), exhausted } -> may a slide start?
export function canStart(cfg, s, c) {
  return !s.active && s.cooldown <= 0 && !!c.sprinting && !!c.onGround && c.speed >= cfg.minSpeed &&
    !c.exhausted && c.stamina >= cfg.staminaCost;
}

export function startSpeed(cfg, speed) {
  return Math.min(cfg.maxStart, Math.max(speed, 0) + cfg.boost);
}

// start along the current velocity (vx, vz): the movement direction, not the look direction
export function start(cfg, s, vx, vz) {
  const sp = Math.hypot(vx, vz);
  if (sp < 1e-6) return false;
  s.active = true; s.t = 0; s.air = 0; s.grade = 0; s.ended = '';
  s.dx = vx / sp; s.dz = vz / sp;
  s.speed = startSpeed(cfg, sp);
  return true;
}

// deceleration (m/s^2) on a grade; negative = speeding up (steep downhill)
export function decel(cfg, grade) {
  return cfg.friction + cfg.slopeGravity * grade;
}

// fold one frame's measured rise dy over horizontal distance dist into the smoothed grade
export function measureGrade(cfg, s, dy, dist, dt) {
  if (dist < 1e-4) return s.grade;
  const g = Math.max(-1.5, Math.min(1.5, dy / dist));
  const k = 1 - Math.exp(-cfg.slopeRate * dt);
  s.grade += (g - s.grade) * k;
  return s.grade;
}

// turn the slide direction toward the wanted direction (wx, wz unit, or 0,0) by at most cfg.steer * dt
export function steer(cfg, s, wx, wz, dt) {
  if (wx === 0 && wz === 0) return;
  const cur = Math.atan2(s.dx, s.dz), want = Math.atan2(wx, wz);
  let d = want - cur;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  if (Math.abs(d) > cfg.steerMaxAngle) return;
  const lim = cfg.steer * dt, a = cur + Math.max(-lim, Math.min(lim, d));
  s.dx = Math.sin(a); s.dz = Math.cos(a);
}

// one frame of speed: friction and slope while on the ground, nothing but time while airborne
export function step(cfg, s, dt, onGround) {
  s.t += dt;
  if (onGround) {
    s.air = 0;
    s.speed = Math.max(0, Math.min(cfg.maxSpeed, s.speed - decel(cfg, s.grade) * dt));
  } else s.air += dt;
  return s.speed;
}

// after collision: the velocity the physics left (vx, vz). Head-on stops the slide (returns false);
// a glancing contact keeps sliding along the wall with what is left.
export function wallContact(cfg, s, vx, vz) {
  const left = Math.hypot(vx, vz);
  if (left < cfg.endSpeed || left < s.speed * cfg.wallKeep) return false;
  s.speed = left; s.dx = vx / left; s.dz = vz / left;
  return true;
}

// why the slide should end now ('slow' | 'time' | 'air'), or '' to go on
export function endReason(cfg, s) {
  if (s.speed < cfg.endSpeed) return 'slow';
  if (s.t >= cfg.maxTime) return 'time';
  if (s.air > cfg.airGrace) return 'air';
  return '';
}

export function finish(cfg, s, reason) {
  s.active = false; s.ended = reason; s.cooldown = cfg.cooldown; s.air = 0;
}

export function tickCooldown(s, dt) {
  if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
}

// horizontal speed a slide-jump leaves with
export function jumpSpeed(cfg, s) {
  return s.speed * cfg.jumpKeep;
}

// 0..1 strength of the slide for camera / view-model effects (speed relative to a fresh slide)
export function intensity(cfg, s) {
  if (!s.active) return 0;
  return Math.max(0, Math.min(1, (s.speed - cfg.endSpeed * 0.5) / (cfg.maxStart - cfg.endSpeed * 0.5)));
}

// a whole slide on a constant grade from ground speed v0, stepped at dt: { time, dist, endSpeed, reason }
export function simulate(cfg, v0, grade = 0, dt = 1 / 120) {
  const s = createSlide();
  if (!start(cfg, s, v0, 0)) return { time: 0, dist: 0, endSpeed: 0, reason: 'none' };
  s.grade = grade;
  let dist = 0, reason = '';
  for (let i = 0; i < 100000 && !reason; i++) {
    step(cfg, s, dt, true);
    reason = endReason(cfg, s);
    if (!reason) dist += s.speed * dt;
  }
  return { time: s.t, dist, endSpeed: s.speed, reason };
}
