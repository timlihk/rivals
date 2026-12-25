// VETERAN / ELITE closing in (called from bot_brain.js _position): when the opponent is beyond the range of
// the weapon the bot means to fight with, or stands well above it (a mezzanine, a watchtower), it heads for
// a spot near the opponent at about that range - at the opponent's level when climbing - preferring spots
// with a line of sight. The decision itself is the pure approachMode() in bot_eval.js.
import { length2 } from './bot_math.js';
import { AI as A, AI_RANGE, rand } from './config.js';
import { approachMode } from './bot_eval.js';
import { spacing } from './bot_team.js';

const SAMPLES = 14;

// the weapon the bot wants to fight with: the sidearm is only a stopgap while its kit gun is out of reach
export function fightGun(bot) {
  if (bot.forceGun) return bot.forceGun;
  if (bot.current === 'revolver' && !bot.diff.simple && bot.kit) return bot.kit.mid;
  return bot.current;
}

export const fightRange = (id, bot) => (AI_RANGE[id] || 14) * (bot?.style?.range || 1);

// Pick and path to an approach spot; true when the bot is now on its way (the caller skips positioning).
export function approach(brain) {
  const bot = brain.bot, b = bot.body, S = bot.senses, m = S.mem;
  const pref = fightRange(fightGun(bot), bot);
  const mode = approachMode(S.dist, m.y - b.y, pref, bot.diff, Math.random());
  if (!mode) return false;
  const n = approachNode(bot, m, pref, mode === 'climb');
  if (!n || !brain._go(n)) return false;
  brain.hold = false; brain.closing = true;
  brain.engageT = mode === 'far' ? 2.5 : 3.5;
  return true;
}

// a walkable spot near the opponent (m: remembered position) on the bot's side, about pref m out; when
// climbing, within a few metres of them and at their height
export function approachNode(bot, m, pref, climb) {
  const g = bot.game, nav = g.nav, b = bot.body;
  const toBot = Math.atan2(b.z - m.z, b.x - m.x);
  let best = null, bs = -Infinity;
  for (let i = 0; i < SAMPLES; i++) {
    const a = toBot + rand(-1, 1) * (climb ? Math.PI : 0.9);
    const r = climb ? rand(1.5, Math.min(pref, 8)) : rand(pref * 0.6, pref * 0.95);
    const n = nav.nodeAt(m.x + Math.cos(a) * r, climb ? m.y : b.y, m.z + Math.sin(a) * r, 2);
    if (!n || !nav.main[n.id]) continue;
    const dy = Math.abs(n.h - m.y);
    if (climb && dy > 1.3) continue;
    let s = -length2(n.x - b.x, n.z - b.z) * 0.05 - dy * 0.3;
    if (g.physics.los(n.x, n.h + A.eyeStand, n.z, m.x, m.y + 1.2, m.z)) s += 3;
    s += spacing(bot, n.x, n.z);
    if (s > bs) { bs = s; best = n; }
  }
  return best;
}
