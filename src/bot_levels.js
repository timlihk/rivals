// Which floors a bot has walked lately, and which one to search next (BOTDUEL, multi-level maps such as The
// Peak, School, Central). Without this every patrol and search leg was asked for at the bot's own height
// (nav.nodeAt(x, bot.y, z)), so a bot never left the floor it spawned on and an opponent standing one terrace
// below was never found. Uses only where the bot itself has been - never the opponent.
//   levelKey(h)                  floor bucket of a height (SEARCH.levelGap m per bucket)
//   noteLevel(bot)               record that the bot stands on its current floor now
//   levelFor(bot, nav, x, z)     height of the floor over (x, z) walked longest ago (never walked: nearest)
//   patrolY(bot, nav, x, z, q)   the height a team bot's lane point is asked for after q s without contact
import { SEARCH } from './config_bot_team.js';

const walked = new WeakMap(); // bot -> Map(floor key -> game time last stood on)

export const levelKey = (h) => Math.round(h / SEARCH.levelGap);

export function noteLevel(bot, h = bot.body.y, now = bot.game.time) {
  let m = walked.get(bot);
  if (!m) { m = new Map(); walked.set(bot, m); }
  m.set(levelKey(h), now);
}

export function levelFor(bot, nav, x, z) {
  const y = bot.body.y;
  const nodes = nav && nav.levelsAt ? nav.levelsAt(x, z, SEARCH.levelReach) : null;
  if (!nodes || !nodes.length) return y;
  if (nodes.length === 1) return nodes[0].h;
  const m = walked.get(bot);
  let best = null, bt = Infinity, bd = Infinity;
  for (const n of nodes) {
    const t = m && m.has(levelKey(n.h)) ? m.get(levelKey(n.h)) : -Infinity, d = Math.abs(n.h - y);
    if (t < bt || (t === bt && d < bd)) { best = n; bt = t; bd = d; }
  }
  return best.h;
}

export function patrolY(bot, nav, x, z, quiet) {
  return quiet > SEARCH.levelQuiet ? levelFor(bot, nav, x, z) : bot.body.y;
}
