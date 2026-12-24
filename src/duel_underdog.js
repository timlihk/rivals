// The duel's underdog shield: whoever trails by RULES.underdog.from rounds or more takes less damage, the more
// the further behind. It keeps a one-sided match between a strong and a
// new player a contest, and it fades by itself as the score closes. Pure: no THREE, no DOM.
// Each page owns its own player's health and both pages know the score, so nothing travels for it: a page scales
// the damage its own player takes (src/player.js) and only names the other side's shield in the round intro.
// Against the computer only the person is shielded. Standard rules only; `taken: []` switches it off.
//   underdogTaken(deficit, U) -> damage multiplier for a side that many rounds behind (1: none)
//   underdogOf(game, U)       -> { me, foe } multipliers for the round being played
//   underdogLine(u, t)        -> the round intro's line about it, '' when nobody is shielded
import { RULES } from './config.js';

const share = (v) => (typeof v === 'number' && v > 0 && v < 1 ? v : 1);

export function underdogTaken(deficit, U = RULES.underdog) {
  if (!U || !Array.isArray(U.taken) || !U.taken.length || !(deficit >= U.from)) return 1;
  return share(U.taken[Math.min(U.taken.length - 1, Math.floor(deficit - U.from))]);
}

const NONE = Object.freeze({ me: 1, foe: 1 });

export function underdogOf(game, U = RULES.underdog) {
  if (!game || game.mode !== 'duel' || !Array.isArray(game.score)) return NONE;
  if (game.matchRules && game.matchRules.id && game.matchRules.id !== 'standard') return NONE;
  const gap = (game.score[1] || 0) - (game.score[0] || 0);
  const me = underdogTaken(gap, U), foe = game.mp ? underdogTaken(-gap, U) : 1;
  return me === 1 && foe === 1 ? NONE : { me, foe };
}

const pct = (m) => Math.round((1 - m) * 100);

export function underdogLine(u, t) {
  if (u.me < 1) return t('duel.shieldYou', { n: pct(u.me) });
  if (u.foe < 1) return t('duel.shieldFoe', { n: pct(u.foe) });
  return '';
}
