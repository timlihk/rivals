// Drag-to-look and stick response of the touch controls (pure maths, no DOM): the acceleration curve of a
// look drag, the stick dead zone and the zoom-dependent look scale. src/input.js calls these per touch
// sample; test/touch_layout.test.mjs covers them.
import { TOUCH } from './config_touch.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Gain multiplier for a finger speed (px/ms): 1 for a slow drag, so fine aiming stays 1:1 and smooth, up to
 * 1 + accel for a fast swipe, so a quick flick still turns the view quickly. Smoothstep in between.
 */
export function touchLookGain(speed, L = TOUCH.look) {
  const v = Number.isFinite(speed) ? speed : 0;
  const t = clamp((v - L.slowSpeed) / (L.fastSpeed - L.slowSpeed), 0, 1);
  return 1 + L.accel * t * t * (3 - 2 * t);
}

/** One look sample: finger movement (px) at a smoothed speed (px/ms) -> look movement (px). */
export function touchLookDelta(dx, dy, speed, L = TOUCH.look, out = null) {
  const res = out || { x: 0, y: 0 };
  const x = clamp(dx, -L.maxStep, L.maxStep), y = clamp(dy, -L.maxStep, L.maxStep);
  if (L.deadZone > 0 && Math.hypot(x, y) < L.deadZone) { res.x = 0; res.y = 0; return res; }
  const g = L.gain * touchLookGain(speed, L);
  res.x = x * g; res.y = y * g;
  return res;
}

/**
 * Time-based accelerated look step: integrates smoothed finger speed over elapsed time dtMs using
 * bounded midpoint substeps so turn angle is consistent across 30/60/120 Hz and irregular touch events.
 */
export function touchLookStep(dx, dy, dtMs, state, L = TOUCH.look, out = null) {
  const res = out || { x: 0, y: 0 };
  const rawX = Number.isFinite(dx) ? dx : 0;
  const rawY = Number.isFinite(dy) ? dy : 0;
  const x = clamp(rawX, -L.maxStep, L.maxStep);
  const y = clamp(rawY, -L.maxStep, L.maxStep);
  const dt = Number.isFinite(dtMs) ? clamp(dtMs, L.minDtMs, L.maxDtMs) : L.minDtMs;
  const tau = L.smoothTauMs;
  let lv = Number.isFinite(state?.v) ? state.v : 0;
  const dist = Math.hypot(x, y);
  if (dist <= 0 || (L.deadZone > 0 && dist < L.deadZone)) {
    lv *= Math.exp(-dt / tau);
    if (state) state.v = lv;
    res.x = 0; res.y = 0;
    return res;
  }
  const v = dist / dt;
  const steps = Math.max(1, Math.min(L.maxSubsteps, Math.ceil(dt / L.substepMs)));
  const subDt = dt / steps;
  const evalDecay = Math.exp(-(0.5 * subDt + L.halfRefMs) / tau);
  const fullDecay = Math.exp(-subDt / tau);
  let gainSum = 0;
  for (let i = 0; i < steps; i++) {
    gainSum += touchLookGain(v + (lv - v) * evalDecay, L);
    lv = v + (lv - v) * fullDecay;
  }
  if (state) state.v = lv;
  const g = L.gain * (gainSum / steps);
  res.x = x * g;
  res.y = y * g;
  return res;
}

/**
 * Which control a touch on the view starts: the floating stick when it lands left of the stick zone and no
 * stick is active yet, otherwise a look drag. The zone test is on the touch position, not on the zone width:
 * without it every touch on the view would move the player and the view could never be turned.
 */
export function startsStick(x, zoneWidth, stickActive) {
  return x < zoneWidth && !stickActive;
}

/**
 * Stick deflection (px from where the thumb landed) -> move vector in [-1, 1]. A radial dead zone keeps a
 * resting thumb from drifting and is rescaled away, so full deflection is still exactly 1. kx / ky: where
 * the knob is drawn (px, follows the thumb, clamped to the radius).
 */
export function stickVector(dx, dy, radius, dead = TOUCH.stick.dead) {
  const m = Math.hypot(dx, dy);
  if (!(radius > 0) || !(m > 1e-6)) return { x: 0, y: 0, kx: 0, ky: 0 };
  const lim = Math.min(1, m / radius);
  const out = lim <= dead ? 0 : (lim - dead) / (1 - dead);
  const ux = dx / m, uy = dy / m;
  return { x: ux * out, y: -uy * out, kx: ux * lim * radius, ky: uy * lim * radius };
}

/**
 * Raw + rescaled analog stick reading without allocation when `out` is provided:
 * { active, mag (0..1 post-deadzone), rawMag (0..1 pre-deadzone), x, y (unit dir), rawX, rawY, kx, ky }.
 */
export function stickAnalog(dx, dy, radius, dead = TOUCH.stick.dead, out = null) {
  const res = out || { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0, kx: 0, ky: 0 };
  const m = Math.hypot(dx, dy);
  res.active = true;
  if (!(radius > 0) || !(m > 1e-6)) {
    res.mag = 0; res.rawMag = 0; res.x = 0; res.y = 0; res.rawX = 0; res.rawY = 0; res.kx = 0; res.ky = 0;
    return res;
  }
  const lim = Math.min(1, m / radius);
  const mag = lim <= dead ? 0 : (lim - dead) / (1 - dead);
  const ux = dx / m, uy = dy / m;
  res.rawMag = lim;
  res.mag = mag;
  res.x = mag > 0 ? ux : 0;
  res.y = mag > 0 ? -uy : 0;
  res.rawX = ux * mag;
  res.rawY = -uy * mag;
  res.kx = ux * lim * radius;
  res.ky = uy * lim * radius;
  return res;
}

/**
 * Read analog movement intent into `out` (keyboard override -> unit vector mag 0/1; else touch stick).
 * Leaves movementAxis() and input.down() completely unchanged for Standard.
 */
export function readAnalogMove(input, out = null, dead = TOUCH.stick.dead) {
  const res = out || { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0 };
  if (!input) {
    res.active = false; res.mag = 0; res.rawMag = 0; res.x = 0; res.y = 0; res.rawX = 0; res.rawY = 0;
    return res;
  }
  const hasK = input.keys && (
    input.keys.has('KeyW') || input.keys.has('ArrowUp') || input.keys.has('KeyS') || input.keys.has('ArrowDown') ||
    input.keys.has('KeyD') || input.keys.has('ArrowRight') || input.keys.has('KeyA') || input.keys.has('ArrowLeft')
  );
  const ky = Number(input.keys?.has('KeyW') || input.keys?.has('ArrowUp') || input.vkeys?.has('KeyW'))
    - Number(input.keys?.has('KeyS') || input.keys?.has('ArrowDown') || input.vkeys?.has('KeyS'));
  const kx = Number(input.keys?.has('KeyD') || input.keys?.has('ArrowRight') || input.vkeys?.has('KeyD'))
    - Number(input.keys?.has('KeyA') || input.keys?.has('ArrowLeft') || input.vkeys?.has('KeyA'));
  if (hasK || kx !== 0 || ky !== 0) {
    const kl = Math.hypot(kx, ky);
    res.active = false;
    res.mag = kl > 0 ? 1 : 0;
    res.rawMag = res.mag;
    res.x = kl > 0 ? kx / kl : 0;
    res.y = kl > 0 ? ky / kl : 0;
    res.rawX = res.x * res.mag;
    res.rawY = res.y * res.mag;
    return res;
  }
  if (input.touch && input.moveAnalog?.active) {
    const a = input.moveAnalog;
    if (res !== a) {
      res.active = true; res.mag = a.mag; res.rawMag = a.rawMag;
      res.x = a.x; res.y = a.y; res.rawX = a.rawX; res.rawY = a.rawY;
    }
    return res;
  }
  if (input.touch) {
    const rx = Number.isFinite(input.moveX) ? input.moveX : 0;
    const ry = Number.isFinite(input.moveY) ? input.moveY : 0;
    const rawLen = Math.hypot(rx, ry);
    const m = Math.min(1, rawLen);
    res.active = m > 0;
    res.mag = m;
    res.rawMag = m > 0 ? dead + (1 - dead) * m : 0;
    res.x = rawLen > 1e-6 ? rx / rawLen : 0;
    res.y = rawLen > 1e-6 ? ry / rawLen : 0;
    res.rawX = rx;
    res.rawY = ry;
    return res;
  }
  res.active = false; res.mag = 0; res.rawMag = 0; res.x = 0; res.y = 0; res.rawX = 0; res.rawY = 0;
  return res;
}

// The zoom-dependent look scale is not here: player.js applies sensitivityScale() of src/aim_optics.js to
// every look input (mouse and touch alike, scaled by the ADS focal scaling setting), so a thumb movement
// covers the same distance on screen at 12x as at 1x without a second factor on the touch side.

// Keyboard and scripted inputs use the normal key path. A deflected thumb keeps its magnitude.
export function movementAxis(input, stick, positive, arrowPositive, negative, arrowNegative) {
  if (input.touch && stick) {
    const pos = input.keys.has(positive) || input.keys.has(arrowPositive) || input.vkeys?.has(positive);
    const neg = input.keys.has(negative) || input.keys.has(arrowNegative) || input.vkeys?.has(negative);
    if (!pos && !neg) return stick;
    return Number(!!pos) - Number(!!neg);
  }
  return Number(input.down(positive) || input.down(arrowPositive))
    - Number(input.down(negative) || input.down(arrowNegative));
}
