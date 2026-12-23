// Connects the sound to events other systems raise: bullet impacts and spent cases from the effects
// (fx.on('impact' | 'casing'), src/fx.js) and soldiers' feet, landings and falling bodies
// (onSoldier, src/soldier_events.js). Soldier footsteps replace the distance-based ones bot.js asks for
// (AudioSys.step with an entity) while they keep coming for that soldier.
import { onSoldier } from './soldier_events.js';
import { stairRunSound } from './stair_motion.js';
import { HOOKS } from './config_audio.js';
import { isRealistic } from './rules.js';
import { footIndex } from './audio_events.js';

// the combatant whose third-person model root this is (null: unknown / the local player)
function owner(game, root) {
  const R = game && game.roster;
  if (!R || !R.list) return null;
  for (const c of R.list) if (c.ent && c.ent.model && c.ent.model.root === root) return c.id === R.localId ? null : c;
  return null;
}

export function hookAudio(sys, game) {
  const off = [];
  if (game.fx && game.fx.on) {
    off.push(game.fx.on('impact', (e) => {
      sys.impact(e.material, e.x, e.y, e.z, !!e.big);
      // true: the rule glanced off. false: it decided not to. null: no rule, so the old share of hard hits.
      if (e.ricochet === true) sys.ricochet(e.x, e.y, e.z);
      else if (e.ricochet == null && HOOKS.ricochetMats.includes(e.material) && !e.big && sys.rnd() < HOOKS.ricochet) sys.ricochet(e.x, e.y, e.z);
    }));
    off.push(game.fx.on('casing', (e) => sys.tink(e.type, e.x, e.y, e.z, e.material, e.speed)));
  }
  const ent = (root) => { const c = owner(game, root); return c && c.ent; };
  off.push(onSoldier('footstep', (root, pos, foot, speed) => {
    const e = ent(root);
    if (!e) return;
    sys.stepEvent[e.id] = game.time || 0;
    const flight = e.movePose?.stair;
    const crouch = isRealistic(game) && !!e.crouching;
    const action = flight ? (e.crouching ? 'crouch' : stairRunSound(flight, e.body.vx, e.body.vz, HOOKS.sprint) ? 'sprint' : 'walk')
      : crouch ? 'crouch'
      : speed > HOOKS.sprint ? 'sprint' : speed < HOOKS.crouch ? 'crouch' : 'walk';
    const b = e.body;
    sys.footstepAt(e, action, -1, pos, footIndex(foot), b ? { vx: b.vx, vz: b.vz, yaw: e.yaw } : null);
  }));
  off.push(onSoldier('land', (root, pos, speed) => { const e = ent(root); if (e && speed > HOOKS.land) sys.footstepAt(e, 'land', -1, pos, -1, { landSpeed: speed }); }));
  off.push(onSoldier('bodyFall', (root, pos, speed) => { if (speed > HOOKS.fall) sys.bodyFall(pos.x, pos.y, pos.z); }));
  return () => off.forEach((f) => f && f());
}
