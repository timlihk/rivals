// Pure perception maths for the AI (no THREE / DOM): vision cone, noticing time, hearing.
// Tunables live in DIFFICULTY (per level) and AI (shared) in src/config.js.

// Multiplier on noticing time for a target `angleDeg` off the view direction:
// 1 inside the central cone, rising to D.periph at the edge of the peripheral cone, Infinity behind it.
export function viewMul(angleDeg, D) {
  const a = Math.abs(angleDeg);
  if (a <= D.fovCentral) return 1;
  if (a > D.fovPeriph) return Infinity;
  const t = (a - D.fovCentral) / (D.fovPeriph - D.fovCentral);
  return 1 + (D.periph - 1) * t * t;
}

// Seconds of continuous sight needed to notice a target.
//   recent: it was fighting this target a moment ago (re-acquisition is faster)
//   moving: the target moves (motion catches the eye), crouched: target is crouched (smaller, slower)
//   alert: the bot heard or felt something and is looking for trouble
//   lightMul: optional lighting / muzzle-flash factor (default 1; > 1 in dim/shadow, < 1 when firing)
export function noticeTime(D, A, angleDeg, dist, recent, moving, crouched, alert, lightMul = 1) {
  const vm = viewMul(angleDeg, D);
  if (vm === Infinity || dist > A.viewRange) return Infinity;
  let t = D.notice * (1 + dist / D.noticeDist) * vm * lightMul;
  if (recent) t *= D.reacquire;
  if (moving) t *= A.movingMul;
  if (crouched) t *= A.crouchMul;
  if (alert) t *= A.alertMul;
  return t;
}

// Lighting & muzzle-flash noticing multiplier (pure). Dim weather / shadows slow noticing; a recent muzzle
// flash in the dark makes a shooter stand out sharply.
export function lightNoticeMul(weatherKey, inSun, firing, T) {
  const base = (T.lightMul && T.lightMul[weatherKey]) || 1;
  if (firing) return base > 1.1 ? 0.55 : 0.75;
  const shade = weatherKey === 'clear' && !inSun ? (T.shadeMul || 1.12) : 1;
  return base * shade;
}

// Accumulate noticing: while seen it rises by dt / time; unseen it decays at A.noticeDecay per second.
export function noticeStep(acc, dt, time, A) {
  if (time === Infinity) return Math.max(0, acc - A.noticeDecay * dt);
  return Math.min(1, acc + dt / time);
}

// How clearly a sound is heard: 0 = not heard, 1 = right next to it. Distance attenuation only
// (no occlusion): loudness is the audible radius in metres, scaled by the bot's hearing.
export function audibility(loudness, dist, hearingMul) {
  const r = loudness * hearingMul;
  if (!(r > 0) || dist >= r) return 0;
  return 1 - dist / r;
}

// Audibility with wall occlusion: quiet sounds (footsteps, reloads) lose ~45% effective radius through
// solid walls while gunshots still carry (~82%).
export function occludedAudibility(loudness, dist, hearingMul, occluded, loudShot, T) {
  const mul = occluded ? (loudness >= loudShot ? T.occlShotMul : T.occlQuietMul) : 1;
  return audibility(loudness, dist, hearingMul * mul);
}

// Radius (m) of the error in the position a sound gives away. Gunshots are sharp and easy to place;
// footsteps and handling noise much less so. Error grows with distance.
export function soundErrorRadius(loudness, dist, A) {
  const k = loudness >= A.loudShot ? A.shotErr : A.stepErr;
  return k[0] + k[1] * dist;
}

// A random point in a disc of radius r around (x, z), written into out {x, z}. rnd() in [0,1).
export function jitterXZ(out, x, z, r, rnd) {
  const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
  out.x = x + Math.cos(a) * d; out.z = z + Math.sin(a) * d;
  return out;
}

// Rough directional estimate when shot from an unseen direction: perturbs the true bearing by +/-spreadRad
// and estimates only a rough range so the bot does not magically know a distant sniper's exact coordinates.
export function unseenHitEstimate(bx, bz, sx, sz, spreadRad, rnd, out) {
  const dx = sx - bx, dz = sz - bz;
  const bearing = Math.atan2(dz, dx) + (rnd() * 2 - 1) * spreadRad;
  const estDist = 6 + rnd() * 18;
  out.x = bx + Math.cos(bearing) * estDist;
  out.z = bz + Math.sin(bearing) * estDist;
  out.err = Math.max(4, estDist * Math.sin(spreadRad));
  return out;
}
