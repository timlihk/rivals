// Old Town's two street posts (round 4). The shared sign post is a bare coloured board, which from the street read
// as a placeholder; here the same post and collider carry an enamel plaque from the town's lettering atlas on both
// faces of a thin steel back, with a rolled edge and two clamp bands. Same kind for the destruction registry.
import { boxGeo, cylGeo, place } from './geo.js';
import { lightProp } from './destruct_registry.js';
import { inscription } from './town_graphics.js';

export const TOWN_SIGN = Object.freeze({ w: 0.96, h: 0.3, y: 2.45, t: 0.018, rim: 0.022 });

// Post at (x, z); the plaque `key` faces both ways along z.
export const townSignPost = lightProp('sign', function townSignPost(b, M, x, z, key) {
  const S = TOWN_SIGN;
  b.add(M.steel, place(cylGeo(0.05, 0.05, 2.8, 8), x, 1.4, z));
  b.collider(x - 0.06, 0, z - 0.06, x + 0.06, 2.8, z + 0.06, { surface: 'metal' });
  b.add(M.steel, place(boxGeo(S.w + S.rim * 2, S.h + S.rim * 2, S.t), x, S.y, z));
  for (const dy of [-0.09, 0.09]) b.add(M.steel, place(cylGeo(0.058, 0.058, 0.03, 8), x, S.y + dy, z));
  for (const s of [-1, 1]) inscription(b, key, x, S.y, z + s * (S.t / 2 + 0.003), S.w, S.h, s > 0 ? 0 : Math.PI);
});
