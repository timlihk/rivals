// Ideal first-damage to final-damage interval against one full-health arena player.
// Run "node tools/weapons-table.mjs" to print the table the design notes must contain.
import { pathToFileURL } from 'node:url';
import { WEAPONS, PLAYER } from '../src/config.js';
import { falloff } from '../src/ballistics_math.js';

export function idealTtk(w, distance, zone = 1) {
  if (distance > (w.range ?? w.arc?.range ?? w.flame?.range ?? Infinity)) return null;
  // A remote charge is already armed at the target. A launcher round has to reach it before expiry.
  if (w.projectile === 'nade40' && distance > w.speed * w.fuse + w.radius) return null;
  const damage = w.dmg * w.pellets * zone * falloff(w, distance);
  // A weapon that does no direct damage (the shrink ray only shrinks) has no time to kill.
  if (!(damage > 0)) return null;
  const shots = Math.ceil(PLAYER.hp / damage);
  // Fire at cadence and start a reload as soon as the last shot is fired.
  // A shell-fed gun needs one shell per subsequent shot once the tube empties.
  const reloads = w.shellReload ? Math.max(0, shots - w.mag) : Math.floor((shots - 1) / w.mag);
  return (shots - 1) * w.interval + reloads * Math.max(0, (w.reloadEmpty ?? w.reload) - w.interval);
}

export function balanceTable() {
  const rows = Object.values(WEAPONS).map(w => {
    const hurting = w.dmg * w.pellets > 0;
    const cells = [10, 30, 60].map(d => {
      const time = idealTtk(w, d);
      return time !== null ? time.toFixed(3) : hurting ? 'out of reach' : 'no damage';
    });
    return '| ' + [w.name, ...cells].join(' | ') + ' |';
  });
  return ['| Weapon | 10 m | 30 m | 60 m |', '|---|---:|---:|---:|', ...rows].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(balanceTable() + '\n');
