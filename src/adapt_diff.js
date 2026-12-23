// Adaptive bot difficulty between team matches (pure: no THREE / DOM; tests in test/adapt_diff.test.mjs).
// The host keeps a streak of one-sided results of matches where every human was on one side and the other side
// was all bots; after TEAM.adaptStreak of them in a row the same way, the results screen offers the host one
// button: "Make bots easier" (the humans lost big) or "Make bots harder" (they won big). The press moves the
// enemy side's difficulty one level within DIFFICULTY; nothing changes during a match or without the press.
//   humansSide(roster)          0 | 1 when all humans share a side and the other side is all bots, else -1
//   oneSided(k, side, limit)    +1 humans won big, -1 lost big, 0 neither (k: [blue, red] kills)
//   nextStreak(prev, result)    { dir: -1 | 0 | 1, n }
//   adaptOffer(streak, diffKey) { dir: 'easier' | 'harder', from, to } or null (no level left that way)
import { TEAM } from './config_team.js';
import { DIFFICULTY } from './config.js';

const LEVELS = Object.keys(DIFFICULTY); // easiest first: easy, normal, hard
export const NO_STREAK = Object.freeze({ dir: 0, n: 0 });

// roster: [{ team, bot }] (bot: true / 1 for a bot)
export function humansSide(roster) {
  const list = Array.isArray(roster) ? roster : [];
  const humans = list.filter((c) => !c.bot), bots = list.filter((c) => c.bot);
  if (!humans.length) return -1;
  const side = humans[0].team;
  if ((side !== 0 && side !== 1) || humans.some((c) => c.team !== side)) return -1;
  const enemy = list.filter((c) => c.team === 1 - side);
  return enemy.length && enemy.every((c) => c.bot) && bots.length ? side : -1;
}

export function oneSided(k, side, limit = Infinity) {
  if ((side !== 0 && side !== 1) || !Array.isArray(k)) return 0;
  const hk = Number(k[side]) || 0, bk = Number(k[1 - side]) || 0;
  if (hk + bk < Math.min(TEAM.adaptMinKills, limit)) return 0;
  if (hk > TEAM.adaptRatio * bk) return 1;
  if (bk > TEAM.adaptRatio * hk) return -1;
  return 0;
}

export function nextStreak(prev, result) {
  if (result !== 1 && result !== -1) return NO_STREAK;
  const p = prev && (prev.dir === 1 || prev.dir === -1) ? prev : NO_STREAK;
  return { dir: result, n: p.dir === result ? p.n + 1 : 1 };
}

export function stepDiff(key, by) {
  const i = LEVELS.indexOf(key);
  const j = i < 0 ? -1 : i + by;
  return j >= 0 && j < LEVELS.length ? LEVELS[j] : null;
}

export function adaptOffer(streak, diffKey) {
  if (!streak || streak.n < TEAM.adaptStreak) return null;
  const by = streak.dir === 1 ? 1 : streak.dir === -1 ? -1 : 0;
  const to = by ? stepDiff(diffKey, by) : null;
  return to ? { dir: by > 0 ? 'harder' : 'easier', from: diffKey, to } : null;
}
