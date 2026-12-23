import { Vector3 } from 'three';
import { GRENADE } from './config.js';
import { COMBAT as C } from './config_combat.js';

const origin = new Vector3(), velocity = new Vector3();

export function tossSpeed(swipe, rise) {
  const motion = Math.min(1, Math.max(0, swipe / C.swipe, rise / C.flick));
  return GRENADE.throwSpeed * (C.tossMin + (1 - C.tossMin) * motion);
}

function cue(g, n, pin) {
  if (pin) g.audio.pin();
  else g.audio.click?.(1800, 0.2);
  if (g.input.touch) globalThis.navigator?.vibrate?.(C.pulseMs);
  n.nextCue = n.fuse - (n.fuse > C.urgent ? C.pulse : C.urgentPulse);
}

export function updateFrag(ar, input, player, allowed) {
  const g = ar.game;
  let n = ar.heldFrag;
  if (!n?.holder) {
    ar.heldFrag = null;
    if (!allowed || !input.hit('KeyG') || ar.grenades <= 0 || ar.throwLock > 0 || ar.switchDir) return;
    ar.grenades--;
    player.protectedUntil = 0;
    n = ar.heldFrag = g.nades.prime(player, g.myId);
    n.startPitch = player.pitch;
    ar.fireQueued = 0;
    cue(g, n, true);
  }
  if (n.fuse <= n.nextCue) cue(g, n, false);
  if (allowed && input.down('KeyG')) return;
  player.chest(origin);
  velocity.set(0, 0, 0);
  if (allowed) {
    player.eyePos(origin);
    player.aimDir(velocity).multiplyScalar(tossSpeed(input.touch ? input.fragSwipe || 0 : 0, player.pitch - n.startPitch));
    velocity.x += player.body.vx * 0.6;
    velocity.y += 2.6 + player.body.vy * 0.3;
    velocity.z += player.body.vz * 0.6;
  }
  g.nades.release(n, origin, velocity);
  ar.heldFrag = null; ar.throwLock = C.handLock; ar.throwT = 1;
}
