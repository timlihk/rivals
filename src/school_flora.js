// Planting of Hillside School, drawn with the shared vegetation set of src/namwai_flora.js (limbed trees,
// leaf cards that shade and move, grass clumps). add() keeps the call the builders already use:
// kind 'broad' (a shade tree), 'palm', 'shrub' (a clipped mass), 'hill' (a distant crown on the slopes).
import { createFlora } from './namwai_flora.js';
import { rng } from './namwai_geo.js';
import { SC_FRAME } from './school_fx.js';
import { treeQueue } from './tree_models.js';

let TURF;
function turfMat(m) {
  if (!TURF) {
    TURF = Object.assign(m.clone(), { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey, userData: m.userData, name: 'School turf' });
    SC_FRAME.push((game, fx) => { TURF.visible = fx.grass; });
  }
  return TURF;
}

// models: the trees in planters and beds become model trees when their pack is loaded (src/tree_models.js)
export function scFlora(seed = 71, models = false) {
  const F = createFlora({ fine: true }), rnd = rng(seed), near = models ? treeQueue() : null;
  return {
    F, rnd,
    add(kind, x, y, z, s = 1, turn = 0) {
      if (near && kind === 'broad' && near.want('upright', x, y - 0.05, z, 4.6 + 3 * s, turn, 3.9 * s)) return;
      if (near && kind === 'palm' && near.want('palm', x, y - 0.05, z, 5.4 * s + 1.6, turn)) return;
      if (kind === 'broad') {
        const h = 2.1 + 1.2 * s + rnd() * 0.5, R = 2.9 * s + rnd() * 0.5, C = [x, y + h + R * 0.42, z];
        F.tree('broad', x, y, z, Math.abs(turn) + 1, h, R, 0.15 * s);
        // sprays of small leaves over the crown's shell, in layers, so its outline is leaves and not cards
        for (let i = 0; i < 26; i++) {
          const a = rnd() * 6.283, e = -0.35 + rnd() * 1.3, k = 0.55 + 0.2 * (i % 3), c = Math.cos(e);
          F.puff('broad', C[0] + Math.cos(a) * c * R * k, C[1] + Math.sin(e) * R * 0.5 * k, C[2] + Math.sin(a) * c * R * k, 0.55, 0.3, 0.55, 5, rnd, { centre: C, wind: 1, card: 0.42, tone: 0.80 + 0.22 * rnd() });
        }
      }
      else if (kind === 'shrub') { F.shrub(x, y - 0.1, z, 0.85 * s, rnd, 0.90); F.shrub(x + (rnd() - 0.5) * 0.5, y, z + (rnd() - 0.5) * 0.5, 0.55 * s, rnd, 1.0); }
      else if (kind === 'palm') {
        const h = 5 * s + rnd();
        F.trunks(0.15).put(0, 1, h, 1, 0, x, y + h / 2 - 0.2, z);
        F.puff('bamboo', x, y + h + 0.1, z, 2 * s, 1.1 * s, 2 * s, 18, rnd, { card: 0.95, wind: 1, tone: 0.90 });
      } else {
        const h = 5 + 5 * s * rnd(), R = 3 + 2.5 * s;
        F.trunks(0.22).put(0, 1, h, 1, 0, x, y + h / 2 - 0.5, z);
        F.puff('broad', x, y + h + R * 0.3, z, R, R * 0.7, R, 14, rnd, { tone: 0.72 + 0.28 * rnd(), wind: 0.7, card: 0.56 });
      }
    },
    // loose shoots along the top of a clipped hedge (x0..x1, z0..z1 at height y)
    shoots(x0, x1, z0, z1, y) {
      for (let i = Math.round((x1 - x0 + z1 - z0) * 5); i > 0; i--) F.puff('shrub', x0 + rnd() * (x1 - x0), y + 0.02, z0 + rnd() * (z1 - z0), 0.16, 0.12, 0.16, 2, rnd, { card: 0.75, wind: 0.6, tone: 0.95 });
    },
    // a clipped hedge (round 4): sprays of scanned leaves over the top and the sides of its box (x0..x1, z0..z1,
    // y0..y1), shaded as one mass from the hedge's middle, so its outline is leaves and not a razor edge
    hedge(x0, x1, z0, z1, y0, y1) {
      const C = [(x0 + x1) / 2, y0, (z0 + z1) / 2], st = 0.27, j = (k) => (rnd() - 0.5) * k;
      const put = (x, y, z) => F.puff('shrub', x, y, z, 0.2, 0.15, 0.2, 2, rnd, { centre: C, card: 0.8, wind: 0.45, tone: 0.84 + 0.22 * rnd() });
      for (let x = x0; x <= x1 + 1e-3; x += st) for (let z = z0; z <= z1 + 1e-3; z += st) put(x + j(0.14), y1 + j(0.09), z + j(0.14));
      for (let y = y0 + 0.14; y < y1 - 0.06; y += st) {
        for (let x = x0; x <= x1 + 1e-3; x += st) for (const z of [z0, z1]) put(x + j(0.14), y + j(0.1), z + j(0.08));
        for (let z = z0 + st; z < z1 - 1e-3; z += st) for (const x of [x0, x1]) put(x + j(0.08), y + j(0.1), z + j(0.14));
      }
    },
    // grass clumps over a rectangle of ground at height y (n per square metre, blades up to h)
    lawn(x0, x1, z0, z1, y, n = 5, h = 0.3) {
      const hm = Math.min(h, 0.26);
      for (let i = (x1 - x0) * (z1 - z0) * n; i > 0; i--) {
        const r = rnd(), sp = r < 0.55 ? 0 : r < 0.82 ? 3 : 1;
        F.grass(x0 + rnd() * (x1 - x0), y, z0 + rnd() * (z1 - z0), hm * (0.45 + 0.55 * rnd()), 0.48 + 0.36 * rnd(), rnd, 0.88, sp, 2);
      }
    },
    // turf: this set is the lawns, drawn with their own copy of the grass material so that a tier can leave them out.
    flush(b, turf, bark) {
      if (near) near.flush(b);
      F.flush({ add(m, g) {
        b.add(turf ? turfMat(m) : (!m.alphaTest && bark) || m, g);
      } });
    },
  };
}
