// Supply crate rules (pure: no THREE, no DOM, nothing mutated).
//   crate { id, owner, team, x, y, z (ground point), age (s since the drop began), used: [ids] }
// It falls under a parachute for dropHeight / fallSpeed s, then each team-mate may take it once (refill), until
// CRATE.life s on the ground have passed. Enemies cannot take it and cannot break it.
import { CRATE } from './config_streaks.js';

export const fallTime = () => CRATE.dropHeight / CRATE.fallSpeed;

export function createCrate({ id, owner, team, x, y, z }) {
  return { id, owner, team, x, y, z, age: 0, used: [] };
}

export const ageCrate = (c, dt) => ({ ...c, age: c.age + dt });
export const landed = (c) => c.age >= fallTime();
export const crateExpired = (c) => c.age >= fallTime() + CRATE.life;
// the crate's height above its ground point while it falls
export const dropOffset = (c) => Math.max(0, CRATE.dropHeight - CRATE.fallSpeed * c.age);

// may player p { id, team, x, y, z } take it now? slack: extra metres the host allows on a remote position
export function canTake(c, p, slack = 0) {
  if (!c || !p || !landed(c) || crateExpired(c) || c.used.includes(p.id)) return false;
  if (p.team !== c.team && !CRATE.enemyUse) return false;
  const d = Math.hypot(p.x - c.x, p.z - c.z);
  return d <= CRATE.useRadius + slack && Math.abs(p.y - c.y) < 2 + slack;
}

export const take = (c, id) => ({ ...c, used: [...c.used, id] });

// every team-mate in teamIds has taken it: it can go early
export const emptied = (c, teamIds) => teamIds.length > 0 && teamIds.every((id) => c.used.includes(id));
