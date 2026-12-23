// Freeze the local player's death report at the moment of the fatal hit (called from Player.damage, before
// the mode hears of the death). Reads only what this client already has: the hit's source point, the
// player's own position and facing, game.lastHurtInfo and the shooter's replicated avatar (a bot here, or a
// remote human's puppet) as it stands now. Stored as game.deathReport, tagged with the life and round it
// belongs to, so a view never shows an old one.
import { deathReport } from './death_report.js';
import { areaLookup } from './death_area.js';

function shooterBody(g, by) {
  if (!by) return null;
  const c = g.roster && typeof g.roster.get === 'function' ? g.roster.get(by) : null;
  const ent = c && c.ent ? c.ent : g.bot && g.bot.id === by ? g.bot : null;
  return ent && ent.body ? { x: ent.body.x, z: ent.body.z } : null;
}

export function captureDeath(g, fromX, fromZ) {
  try {
    const p = g.player, info = g.lastHurtInfo || { weapon: 'gun', by: 0 };
    const id = (g.roster && g.roster.local && g.roster.local.id) || g.myId || 0;
    const r = deathReport({
      victim: { x: p.body.x, z: p.body.z, yaw: p.yaw, id },
      from: { x: fromX, z: fromZ },
      shooter: shooterBody(g, info.by),
      info,
      areaAt: areaLookup(g.mapKey),
    });
    return { ...r, life: p.life, round: g.round, mode: g.mode, at: g.time };
  } catch (e) {
    return null; // the explanation is a nicety: a death must never fail because of it
  }
}
