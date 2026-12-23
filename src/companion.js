import { AI_TEAM as T } from './config_bot_team.js';

// The once-a-second squad pass assigns by stable roster rank, never proximity.
// A dead or parked teammate keeps their place in line for the next life.
export function pairCompanion(game, bot, rank, humans) {
  const available = c => c.ent?.alive && !game.net?.recovery?.away?.has(c.owner);
  const preferred = humans[rank];
  const mate = preferred && (available(preferred) ? preferred : humans.find(available));
  const next = mate?.ent || null;
  if (next !== bot.companion) {
    bot.companion = next;
    bot.regrouping = false;
    bot.regroupAt = 0;
    bot._ldrMoveT = undefined;
    bot._ldrX = bot._ldrZ = undefined;
  }
  return next;
}

// Called only during patrol. Use ordinary navigation and the squad path budget.
export function regroup(bot) {
  const leader = bot.companion;
  if (!leader?.alive || !bot.game.tdm?.rules?.companions) return null;
  const b = bot.body, l = leader.body, g = bot.game;
  const d = Math.hypot(l.x-b.x, l.y-b.y, l.z-b.z);
  bot.regrouping = d > (bot.regrouping ? T.followDist : T.regroupFar);
  if (!bot.regrouping || g.time < bot.regroupAt) return null;
  bot.regroupAt = g.time + T.regroupEvery;
  return g.nav.randomNear(l.x, l.y, l.z, T.followMin, T.followDist, T.regroupSamples);
}
