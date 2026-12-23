import { AIM, PLAYER, clamp, lerp } from './config.js';
import { SLIDE } from './config_move.js';
import { HANDLING as H } from './config_handling.js';
import { firstShotSpread } from './aim_optics.js';

export function raiseRemaining(previous, id, sprinting, dt) {
  return sprinting ? H.raise[id] || 0 : Math.max(0, previous - dt);
}

// A small part of a turn arrives through an exponential filter. Integrating a constant
// input rate over dt keeps the response consistent at 30/60/120 Hz. Angles are radians.
export function turnRemainder(old, delta, raise, dt) {
  if (!(raise > 0 && dt > 0)) return 0;
  const tau = H.turnTimeShare * raise;
  const delivered = -Math.expm1(-dt / tau);
  const limit = H.maxTurnLag * Math.PI / 180;
  return clamp(old * (1 - delivered) + delta * H.turnShare * tau / dt * delivered, -limit, limit);
}

export function landingSettle(speed) {
  return H.landSeconds * clamp((speed - H.landFrom) / (H.landFull - H.landFrom), 0, 1);
}

export function recoilScale(ads, speed, crouched, grounded) {
  const move = clamp(speed / PLAYER.walk, 0, 1.6);
  const k = lerp(AIM.recoilHip, AIM.recoilAds, ads) + AIM.recoilMove * move;
  return k * (crouched ? AIM.recoilCrouch : 1) * (grounded ? 1 : AIM.recoilAir);
}

// The sight and the AI supply their own ADS fraction. The cone for that fraction is shared.
export function shotSpread(st, f, sliding, land, lean) {
  const d = st.def, ads = f.ads, move = clamp(f.speed / PLAYER.walk, 0, 1.6);
  let s = lerp(d.spreadHip, d.spreadAds, ads) + st.bloom * (1 - ads * 0.65)
    + d.moveSpread * move * (1 - ads * (1 - AIM.adsMoveKeep));
  if (!f.grounded && !sliding) s += AIM.jumpSpread;
  if (sliding) s += SLIDE.spreadAdd * (1 - ads * 0.5);
  return s * lean * (ads ? lerp(1, firstShotSpread(f), ads) : 1) + H.landSpread * land / H.landSeconds;
}
