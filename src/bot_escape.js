// A short physical backstep when normal steering makes no progress or a visible hazard is close.
// Samples a capsule-width corridor and checks for a floor at its end before committing.
import { GRENADE, PLAYER } from './config.js';
import { droneTune } from './drone_rules.js';
import { BOT_TUNING as T } from './bot_hooks.js';

export function escapeStep(bot, awayX, awayZ) {
  const g = bot.game, b = bot.body, bounds = g.map.bounds;
  const start = Math.atan2(awayZ, awayX), height = b.h, r = b.r;
  let best = 0;
  for (let i = 0; i < T.escapeRays; i++) {
    const a = start + Math.ceil(i / 2) * (i % 2 ? -1 : 1) * Math.PI * 2 / T.escapeRays;
    const dx = Math.cos(a), dz = Math.sin(a);
    let reach = 0;
    for (let d = T.escapeProbe; d <= T.escapeDistance; d += T.escapeProbe) {
      const x = b.x + dx*d, z = b.z + dz*d;
      if (x < bounds.minX+r || x > bounds.maxX-r || z < bounds.minZ+r || z > bounds.maxZ-r ||
          !g.physics.boxFree(x,b.y+PLAYER.stepHeight,z,r,height) ||
          g.physics.boxFree(x,b.y-T.escapeDrop,z,r,T.escapeDrop+PLAYER.stepHeight)) break;
      reach = d;
    }
    if (reach <= best) continue;
    best = reach;
    bot.escapeX = b.x + dx*reach; bot.escapeZ = b.z + dz*reach;
    if (reach >= T.escapeDistance) break;
  }
  if (!best) return false;
  bot.escapeUntil = g.time + T.escapeTime;
  bot.pathWant = bot.path = null;
  const br = bot.brain;
  bot.badDest = br.dest; bot.badDestUntil = g.time + T.badGoalTime;
  br.dest = br.coverNode = null; br.hold = br.waiting = br.crouch = false;
  return true;
}

function avoidExplosives(bot, list, charges) {
  if (!list) return false;
  const b = bot.body, g = bot.game;
  for (let i = 0; i < list.length; i++) {
    const item = list[i], p = item.pos;
    if (item.holder === bot) continue;
    if (charges && (item.owner === bot.id || !g.roster.hostile(item.owner, bot.id, false))) continue;
    const dx = b.x - p.x, dy = b.y + 1 - p.y, dz = b.z - p.z;
    const radius = (item.def || GRENADE).radius;
    if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
    if (g.physics.los(b.x, b.y + 1.2, b.z, p.x, p.y, p.z) && escapeStep(bot, dx, dz)) return true;
  }
  return false;
}

// a sortie's diving drone close by: get out of its way (it screams, so eyes are not needed)
function avoidDive(bot) {
  const g = bot.game, B = droneTune(g).bot, b = bot.body;
  if (!B || !g.specials?.divingNear) return false;
  const at = g.specials.divingNear(bot.id, b, B.diveDodge);
  return !!at && escapeStep(bot, b.x - at.x, b.z - at.z);
}

export function nearbyHazard(bot) {
  const g = bot.game, b = bot.body;
  if (avoidDive(bot)) return true;
  if (avoidExplosives(bot, g.nades?.list, false) ||
      avoidExplosives(bot, g.gadgets?.stickies?.list, true)) return true;
  const S = bot.senses, enemy = S.focus.ent;
  if (S.visible && (enemy.current === 'flamer' || enemy === g.player && g.arsenal?.cur?.def.flame) &&
      S.dist < T.flameAvoid) return escapeStep(bot, b.x - S.mem.x, b.z - S.mem.z);
  return false;
}
