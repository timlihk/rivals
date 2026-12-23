// Both movement profiles and host bots read the actual support collider.
// Use the same footing names as footsteps, independent of audio, rain and render tier.
import { groundAt } from './audio_util.js';
import { stepSurface } from './audio_synth_steps.js';
import { isRealistic } from './rules.js';
import { COMBAT as C } from './config_combat.js';
import { fallDamage } from './combat_response.js';
import { teamHeld } from './team_countdown.js';

// The Standard preset restores the fall injuries the game always had before the Realistic preset (design
// decision 2026-12-17): the same threshold and curve (COMBAT.safeLanding / hardLanding), no footing modifier
// and no HUD warning. Realistic keeps its footing share (COMBAT.landingShare) and its warning and cost toasts.
export function landingLoss(game, b) {
  if (!(b.landSpeed > C.safeLanding)) return 0;
  if (!isRealistic(game)) return fallDamage(b.landSpeed);
  const floor = groundAt(game.physics, b.x, b.y, b.z);
  const surface = stepSurface(floor.material, floor.tag, floor.foot);
  const share = Object.hasOwn(C.landingShare, surface) ? C.landingShare[surface] : 1;
  return fallDamage(b.landSpeed, share);
}

// Both presets hurt the same way: alive, in a live match, not practising, not grapple-protected.
function vulnerable(player) {
  const g = player.game;
  return !teamHeld(g) && player.alive && g.state === 'live' && !g.specials?.fallSafe?.();
}

export function warnFall(player) {
  if (!isRealistic(player.game)) { player.fallWarned = false; return; }
  const b = player.body;
  if (b.onGround || b.vy >= 0) { player.fallWarned = false; return; }
  if (!player.fallWarned && b.vy <= -C.warnSpeed && vulnerable(player)) {
    player.fallWarned = true;
    player.game.hud?.toast?.('Hard landing ahead', C.landingToastMs);
  }
}

export function landPlayer(player) {
  player.fallWarned = false;
  if (!vulnerable(player)) return;
  const g = player.game, b = player.body, injury = landingLoss(g, b);
  if (!injury) return;
  g.lastHurtInfo = { weapon:'fall', head:false, lethal:false, by:0 };
  if (isRealistic(g)) g.hud?.toast?.('Fall · −' + Math.ceil(injury) + ' HP', C.landingToastMs);
  player.damage(injury, b.x, b.z, true, false, 'limb', true);
}
