// Co-op Survival: how big an enemy of a kind is drawn. A leader and a heavy are bigger than a
// soldier, so a player sees at once who is who. The hit volumes are attached to the drawn body and grow with it.
// The size is kept as the soldier's base size, which the shrink ray's own scaling multiplies (src/specials_play_view.js).
import { SOLDIER } from './soldier_config.js';
import { kindScale } from './coop_waves.js';

const EPS = 1e-3;

// kind: a COOP.kinds key, or null for an ordinary soldier again
export function sizeSoldier(ent, kind) {
  const root = ent && ent.model && ent.model.root;
  if (!root || !root.scale || !root.userData) return 1;
  const k = kindScale(kind), want = SOLDIER.scale * k, old = root.userData.baseScale ?? SOLDIER.scale;
  if (Math.abs(old - want) < EPS) return k;
  const shrunk = root.scale.x / old; // 1 unless a shrink ray holds it smaller right now
  root.userData.baseScale = want;
  root.scale.setScalar(want * shrunk);
  return k;
}
