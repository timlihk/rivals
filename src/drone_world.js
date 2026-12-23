// What the drone collides with (the world side of src/special_drone.js's `sweep` and `unstick` inputs):
//   * every collision box, bullet-passable ones too (railings, fences, the invisible bounds walls and cliff
//     guards: a quadcopter hits a railing that a bullet would fly through), hull parts where a hull has them;
//   * the drone-only hull of drawn shapes with no box (pitched roofs, gables, trusses: src/drone_hull.js);
//   * four walls on the map bounds, so the drone stays over the play area;
//   * unbroken window glass (the destruct runtime's pane index). A pane that has been shot out is open.
// The sphere is tested against boxes grown by its radius (src/drone_sweep.js), not a single centre ray.
import { DRONE, DRONE_HULL } from './config_specials.js';
import { paneContact, pushOut, sweepBoxes } from './drone_sweep.js';
import { collectHull, DroneHull } from './drone_hull.js';
import { isGlassMat } from './destruct_glass.js';

const WALL = 2;        // m thickness of a bounds wall
const WALL_LO = -1e3, WALL_HI = 1e4;
const PANE_REACH = 4;  // m past the move a pane is looked for (an oblique contact starts r / cos away)

export function boundsWalls(b) {
  if (!b || ![b.minX, b.maxX, b.minZ, b.maxZ].every(Number.isFinite)) return [];
  return [
    { minX: b.minX - WALL, maxX: b.minX, minY: WALL_LO, maxY: WALL_HI, minZ: b.minZ - WALL, maxZ: b.maxZ + WALL },
    { minX: b.maxX, maxX: b.maxX + WALL, minY: WALL_LO, maxY: WALL_HI, minZ: b.minZ - WALL, maxZ: b.maxZ + WALL },
    { minX: b.minX - WALL, maxX: b.maxX + WALL, minY: WALL_LO, maxY: WALL_HI, minZ: b.minZ - WALL, maxZ: b.minZ },
    { minX: b.minX - WALL, maxX: b.maxX + WALL, minY: WALL_LO, maxY: WALL_HI, minZ: b.maxZ, maxZ: b.maxZ + WALL },
  ];
}

/**
 * @param {object} game reads game.physics, game.droneHull, game.map.bounds, game.destruct lazily (a map load
 *   replaces them)
 */
export function createDroneWorld(game) {
  const list = [];
  const hit = { t: 0, nx: 0, ny: 0, nz: 0 };
  const pane = {};
  let wallsFor = null, walls = [];

  function gather(x0, z0, x1, z1) {
    const phys = game.physics;
    let n = phys && phys.boxesNear ? phys.boxesNear(x0, z0, x1, z1, list) : 0;
    if (game.droneHull) n = game.droneHull.boxesIn(x0, z0, x1, z1, list, n);
    const b = game.map && game.map.bounds;
    if (b !== wallsFor) { wallsFor = b; walls = boundsWalls(b); }
    for (let i = 0; i < walls.length; i++) list[n++] = walls[i];
    return n;
  }

  // the nearest unbroken pane on the centre ray, as a sphere contact
  function glass(x, y, z, dx, dy, dz, dist, r) {
    const d = game.destruct;
    if (!d || typeof d.firstPane !== 'function') return null;
    if (!d.firstPane(x, y, z, dx, dy, dz, dist + PANE_REACH, pane)) return null;
    const cos = Math.abs(dx * pane.nx + dy * pane.ny + dz * pane.nz);
    const t = paneContact(pane.t, r, cos);
    return t <= dist ? { t, nx: pane.nx, ny: pane.ny, nz: pane.nz } : null;
  }

  return {
    /** @type {import('./special_drone.js').SphereSweep} */
    sweep(x, y, z, r, dx, dy, dz, dist) {
      if (!(dist > 0) || !(r >= 0)) return null;
      const ex = x + dx * dist, ez = z + dz * dist, pad = r + 0.05;
      const n = gather(Math.min(x, ex) - pad, Math.min(z, ez) - pad, Math.max(x, ex) + pad, Math.max(z, ez) + pad);
      const box = sweepBoxes(list, n, x, y, z, r, dx, dy, dz, dist, hit) ? { t: hit.t, nx: hit.nx, ny: hit.ny, nz: hit.nz } : null;
      const g = glass(x, y, z, dx, dy, dz, box ? box.t : dist, r);
      return g || box;
    },
    /** Push a sphere out of whatever it overlaps; null when it was already free. */
    unstick(x, y, z, r) {
      const pad = r + 0.05;
      const n = gather(x - pad, z - pad, x + pad, z + pad);
      const out = pushOut(list, n, { x, y, z }, r, DRONE.skin);
      return out.moved ? { x: out.x, y: out.y, z: out.z } : null;
    },
    /** Build the drone hull's columns near (x, z) for up to budgetMs. */
    warm(x, z, budgetMs = DRONE_HULL.warmMs) {
      return game.droneHull ? game.droneHull.warm(x, z, budgetMs) : 0;
    },
  };
}

// Materials a drone flies through: glass is the pane index's job; foliage, water, sky, decals and effects are
// not solid. Names come from the material library key, the material's own name, or its family tag.
const SOFT = /bark|branch|twig|glass|glazing|water|sky|decal|leaf|leaves|foliage|grass|ivy|creeper|vine|hedge|shrub|cypress|grove|hills|far\b|shadow|contact|blob|fog|cloud|haze|beam|glow|smoke|dust|puddle|stain|grime/i;

export function softMaterial(mat, M, keys) {
  if (!mat) return true;
  if (isGlassMat(mat, M) || mat.transparent === true || mat.alphaTest > 0) return true;
  const u = mat.userData || {};
  const name = (keys && keys.get(mat)) || u.fakeKey || (typeof mat === 'object' && mat.name) || u.family || '';
  return SOFT.test(String(name));
}

/**
 * The drone-only hull of a world that has been built but not merged yet (call between map.build and wb.build).
 * @param {{batches:Map<object, Array<object>>, colliders:Array<object>}} wb
 * @param {{bounds?:object}} map
 * @param {object} [M] material library (its keys name the materials)
 */
export function hullFor(wb, map, M) {
  const keys = new Map();
  if (M && typeof M === 'object') for (const k of Object.keys(M)) if (M[k] && typeof M[k] === 'object') keys.set(M[k], k);
  return new DroneHull(collectHull(wb.batches, wb.colliders, { bounds: map && map.bounds, skip: (m) => softMaterial(m, M, keys) }));
}
