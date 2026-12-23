import { dropAtRange } from './ballistics_flight.js';
import { ROUNDS } from './config_ballistics.js';
import { realProfile, trajectory } from './ballistics_real.js';

const RANGES = { bullet: [100, 200, 300], arrow: [10, 25, 50], rocket: [10, 25, 50] };

// rules: the match's preset (src/rules.js). Realistic marks are the drop below the zeroed sight line.
export function weaponDropTable(def, rules) {
  const real = rules && rules.flight && def.muzzleVel ? realProfile((ROUNDS[def.id] || def).calibre) : null;
  if (real) return RANGES.bullet.map(rangeM => ({ rangeM, dropM: Math.max(0, trajectory(real, rangeM)?.drop ?? 0) }));
  if (!def.muzzleVel) return (RANGES[def.projectile] || []).map(rangeM => ({
    rangeM, dropM: dropAtRange(rangeM, def.speed, 0, def.gravity),
  }));
  const profile = ROUNDS[def.id] || def;
  return RANGES.bullet.map(rangeM => ({
    rangeM, dropM: dropAtRange(rangeM, profile.muzzleVel, profile.dragRate, profile.gravity),
  }));
}
