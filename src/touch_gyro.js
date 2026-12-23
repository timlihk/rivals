import { MOBILE as M } from './config_touch.js';

// RotationRate is deg/s around device X (beta) and Y (gamma). Rotate these
// axes into screen coordinates before integrating, including reverse landscape.
export function gyroStep(beta, gamma, angle, dt, gain, out) {
  const a = (angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const k = gain * Math.min(M.gyroMaxDt, Math.max(0, dt)) * M.gyroPixelsPerDegree;
  const limit = (v) => (Number.isFinite(v) ? Math.max(-M.gyroMaxRate, Math.min(M.gyroMaxRate, v)) : 0);
  const x = limit(beta),
    y = limit(gamma);
  out.x = -(x * s + y * c) * k;
  out.y = -(x * c - y * s) * k;
  return out;
}
export function attachGyro(input, profile) {
  let bx = 0,
    by = 0,
    rawX = 0,
    rawY = 0;
  let last = 0,
    installed = false,
    generation = 0;
  const out = { x: 0, y: 0 };
  function sample(e) {
    const t = e.timeStamp,
      dt = (t - last) / 1000;
    const active =
      input.touchOn &&
      !document.hidden &&
      !input.locked &&
      !window.__game?.paused &&
      (profile.gyro === 'always' || (profile.gyro === 'ads' && input.adsOn));
    rawX = Number(e.rotationRate?.beta) || 0;
    rawY = Number(e.rotationRate?.gamma) || 0;
    if (last && active && dt <= M.gyroMaxDt && e.rotationRate) {
      gyroStep(
        rawX - bx,
        rawY - by,
        screen.orientation?.angle ?? window.orientation ?? 0,
        dt,
        profile.gyroGain,
        out
      );
      input.mdx += out.x;
      input.mdy += out.y;
    }
    last = active ? t : 0;
  }
  return {
    center() {
      last = 0;
      if (Math.hypot(rawX, rawY) <= M.gyroRestRate) {
        bx = rawX;
        by = rawY;
      }
    },
    async enable(mode) {
      const token = ++generation;
      last = 0;
      if (installed) window.removeEventListener('devicemotion', sample);
      installed = false;
      if (mode === 'off') return true;
      try {
        const api = window.DeviceMotionEvent;
        if (
          !api ||
          (api.requestPermission && (await api.requestPermission()) !== 'granted') ||
          generation !== token
        )
          return false;
        window.addEventListener('devicemotion', sample);
        installed = true;
        return true;
      } catch {
        return false;
      }
    },
  };
}
