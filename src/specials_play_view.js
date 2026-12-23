// Per-frame presentation of the specials, after the squad has moved: the shrink beams, the device in hand,
// the touch labels, the model scales and the strand pinned to the rendered muzzle.
import { DRONE_HULL, GRAPPLE } from './config_specials.js';
import { animateDevice, paintWorld } from './specials_present.js';
import { copy3 } from './specials_play_fx.js';
import { stepAlerts } from './drone_alerts.js';
import { droneTune } from './drone_rules.js';

export function hideAll(sp) {
  if (!sp._painted) return;
  sp._painted = false; sp.hud.sync(null); sp.alert?.sync(null); sp._note = null; sp._droneLos?.clear();
  for (const pool of [sp._ropes, sp._beams, sp._drones]) for (const rec of pool) rec.on = false;
  sp.draw?.sync(sp._view, 0, true);
  sp.remote.clear(); sp.slots.clear(); sp._yanked.clear();
}

export function stepFrame(sp, dt) {
  const g = sp.g;
  if (g.state === 'menu' || g.state === 'matchEnd' || g.state === 'loading') { sp.hud.sync(null); sp.alert?.sync(null); return; }
  const p = g.player;
  sp._fpBeam = -1;
  if (p && p.alive && g.input && g.input.btn && g.input.btn[0] && g.arsenal && g.arsenal.current === 'shrink' && !p.pilotLocked && g.state === 'live' && sp.allowed()) {
    sp._beamFrom(p, sp._id(p), 0);
  }
  if (p) sp._stepShrink(p, dt);
  const R = g.roster;
  if (R) {
    for (let i = 0; i < R.list.length; i++) {
      const c = R.list[i];
      if (c.kind === 'bot' && R.isMine(c.id) && c.ent && !c.ent.remote) sp._stepShrink(c.ent, dt);
    }
  }
  sp._remoteYanks(dt);
  paintWorld(sp, dt);
  sp._touch(p);
  if (p && g.arsenal) animateDevice(g.arsenal, g.arsenal.models[g.arsenal.current], sp.slot(p), dt, !!g.input.btn[0]);
  sp._scales();
  sp._hum(p);
  stepAlerts(sp, p);
  warmHull(sp, p);
  sp._beam.clear();
  sp._did.clear();
}

// The drone-only hull is built a column at a time (src/drone_hull.js). Build it ahead of need, nearest to the
// local drone or player first: more per frame before the round is live, a sliver of a frame during play.
export function warmHull(sp, p) {
  const g = sp.g, hull = g.droneHull;
  if (!hull || hull.complete || !sp.allowed() || !p) return;
  const s = sp.slots.get(sp._id(p));
  const at = s && s.drone.present ? s.drone.pos : p.body;
  sp._world.warm(at.x, at.z, g.state === 'live' ? DRONE_HULL.warmMs : DRONE_HULL.warmEarlyMs);
}

export function touch(sp, player) {
  const input = sp.g.input;
  if (!input || !input.setFlyMode) return;
  const s = player && sp.slots.get(sp._id(player));
  const flying = !!(s && s.drone.phase !== 'idle');
  input.setFlyMode(flying, !!droneTune(sp.g).boost);
  if (!input.setAdsMode) return;
  if (flying && sp.g.arsenal && sp.g.arsenal.current === 'drone') input.setAdsMode('recall');
  else if (input.adsMode === 'recall') {
    const def = sp.g.arsenal?.states?.[sp.g.arsenal.current]?.def;
    input.setAdsMode(def && (def.noAds || def.melee) ? 'none' : 'aim');
  }
  if (sp.g.arsenal?.models && sp.g.arsenal.current === 'drone') {
    const m = sp.g.arsenal.models[sp.g.arsenal.current];
    if (m?.holder) m.holder.visible = player.alive && (!flying || s.drone.phase === 'deploying');
  }
}

export function scales(sp) {
  const R = sp.g.roster;
  if (!R) return;
  for (let i = 0; i < R.list.length; i++) {
    const c = R.list[i];
    const root = c.ent && c.ent.model && c.ent.model.root;
    if (!root || !root.scale) continue;
    if (root.userData.baseScale == null) root.userData.baseScale = root.scale.x || 1;
    let sc = 1;
    const owned = sp.slots.get(c.id);
    if (owned && !c.ent.remote && c.ent !== sp.g.player) sc = owned.shrink.scale;
    else {
      const rem = sp.remote.get(c.id);
      if (rem && rem.ss) sc = rem.ss.scale;
    }
    root.scale.setScalar(root.userData.baseScale * sc);
  }
}

// The simulation can run several times between draws. Pin the visible strand to the
// current camera and gun pose after both have moved, especially during a fast swing.
export function alignMuzzle(sp) {
  if (!sp._painted || !sp.draw || (sp._fpRope < 0 && sp._fpBeam < 0)) return;
  const beam = sp.g.arsenal.current === 'shrink';
  const index = beam ? sp._fpBeam : sp._fpRope;
  if (index < 0 || (!beam && sp.g.arsenal.current !== 'grapple')) return;
  const rec = (beam ? sp._beams : sp._ropes)[index];
  const muzzle = sp._muzzle(sp.g.player, sp._v);
  copy3(rec.a, muzzle);
  if (!beam) {
    const gr = sp.slots.get(sp.g.myId)?.grapple;
    if (gr?.phase === 'released' && gr.anchor) {
      const u = Math.min(1, gr.t / GRAPPLE.retractTime);
      rec.b.x = gr.anchor.x + (muzzle.x - gr.anchor.x) * u;
      rec.b.y = gr.anchor.y + (muzzle.y - gr.anchor.y) * u;
      rec.b.z = gr.anchor.z + (muzzle.z - gr.anchor.z) * u;
      rec.len = muzzle.distanceTo(rec.b);
    }
  }
  sp.draw.refreshStrand(index, rec, beam);
}
