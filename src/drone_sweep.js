// Sphere against axis-aligned boxes for the drone (pure: no THREE, no game state). A sphere of radius r
// touching a box is the same as its centre touching the box grown by r on every side (the corners of that
// grown box are square instead of round, so the drone stops up to 0.73 r early at an outside corner and
// never late). Boxes are { minX, minY, minZ, maxX, maxY, maxZ }; the caller passes the ones near the move.

const NONE = -1;

/**
 * First contact of a moving sphere with a list of boxes.
 * @param {ArrayLike<object>} boxes candidate boxes
 * @param {number} n how many of them to read
 * @param {number} x centre
 * @param {number} y
 * @param {number} z
 * @param {number} r radius
 * @param {number} dx unit direction
 * @param {number} dy
 * @param {number} dz
 * @param {number} dist how far the centre wants to travel
 * @param {{t:number,nx:number,ny:number,nz:number}} out filled on a contact
 * @returns {boolean} true when the sphere touches a box within dist (out.t is the centre's travel to it)
 */
export function sweepBoxes(boxes, n, x, y, z, r, dx, dy, dz, dist, out) {
  let best = dist, found = false, bnx = 0, bny = 0, bnz = 0;
  for (let i = 0; i < n; i++) {
    const c = boxes[i];
    const hit = slab(c.minX - r, c.minY - r, c.minZ - r, c.maxX + r, c.maxY + r, c.maxZ + r, x, y, z, dx, dy, dz, best);
    if (hit === null) continue;
    best = hit.t; bnx = hit.nx; bny = hit.ny; bnz = hit.nz; found = true;
  }
  if (found) { out.t = best; out.nx = bnx; out.ny = bny; out.nz = bnz; }
  return found;
}

const _hit = { t: 0, nx: 0, ny: 0, nz: 0 };
const _lo = [0, 0, 0], _hi = [0, 0, 0], _o = [0, 0, 0], _d = [0, 0, 0];

// Ray slab test against one grown box. A centre already inside the box that is moving deeper reports a
// contact at 0 on the face it is closest to; one moving out (or along) is let go, so a drone that starts
// overlapping can always leave.
function slab(x0, y0, z0, x1, y1, z1, ox, oy, oz, dx, dy, dz, maxT) {
  _lo[0] = x0; _lo[1] = y0; _lo[2] = z0; _hi[0] = x1; _hi[1] = y1; _hi[2] = z1;
  _o[0] = ox; _o[1] = oy; _o[2] = oz; _d[0] = dx; _d[1] = dy; _d[2] = dz;
  if (ox > x0 && ox < x1 && oy > y0 && oy < y1 && oz > z0 && oz < z1) return inside();
  let t0 = 0, t1 = maxT, axis = NONE, sign = 0;
  for (let k = 0; k < 3; k++) {
    const o = _o[k], d = _d[k];
    if (d > -1e-12 && d < 1e-12) { if (o < _lo[k] || o > _hi[k]) return null; continue; }
    let a = (_lo[k] - o) / d, b = (_hi[k] - o) / d, s = -1;
    if (a > b) { const t = a; a = b; b = t; s = 1; }
    if (a >= t0) { t0 = a; axis = k; sign = s; }
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  if (axis === NONE) return null;
  // touching a face while moving along or away from it is not a contact
  if (sign * _d[axis] >= 0) return null;
  _hit.t = t0; _hit.nx = axis === 0 ? sign : 0; _hit.ny = axis === 1 ? sign : 0; _hit.nz = axis === 2 ? sign : 0;
  return _hit;
}

function inside() {
  let axis = 0, sign = -1, depth = Infinity;
  for (let k = 0; k < 3; k++) {
    const dLo = _o[k] - _lo[k], dHi = _hi[k] - _o[k];
    if (dLo < depth) { depth = dLo; axis = k; sign = -1; }
    if (dHi < depth) { depth = dHi; axis = k; sign = 1; }
  }
  if (sign * _d[axis] >= 0) return null;
  _hit.t = 0; _hit.nx = axis === 0 ? sign : 0; _hit.ny = axis === 1 ? sign : 0; _hit.nz = axis === 2 ? sign : 0;
  return _hit;
}

/**
 * Push a sphere out of every box it overlaps, along the shortest way out of each in turn.
 * @param {ArrayLike<object>} boxes
 * @param {number} n
 * @param {{x:number,y:number,z:number}} p centre (not written)
 * @param {number} r radius
 * @param {number} skin metres left between the sphere and the face it was pushed to
 * @param {number} [passes] how many times to go over the list (a push out of one box can land in another)
 * @returns {{x:number,y:number,z:number,moved:boolean}} the free centre
 */
export function pushOut(boxes, n, p, r, skin, passes = 4) {
  let x = p.x, y = p.y, z = p.z, moved = false;
  for (let pass = 0; pass < passes; pass++) {
    let any = false;
    for (let i = 0; i < n; i++) {
      const c = boxes[i];
      const lx = x - (c.minX - r), hx = (c.maxX + r) - x, ly = y - (c.minY - r), hy = (c.maxY + r) - y;
      const lz = z - (c.minZ - r), hz = (c.maxZ + r) - z;
      if (lx <= 0 || hx <= 0 || ly <= 0 || hy <= 0 || lz <= 0 || hz <= 0) continue;
      const m = Math.min(lx, hx, ly, hy, lz, hz);
      if (m === lx) x -= lx + skin; else if (m === hx) x += hx + skin;
      else if (m === ly) y -= ly + skin; else if (m === hy) y += hy + skin;
      else if (m === lz) z -= lz + skin; else z += hz + skin;
      any = true; moved = true;
    }
    if (!any) return { x, y, z, moved };
  }
  // wedged between boxes that push it back and forth: take the nearest face exit that is free of all of them
  // never farther than one diameter: a longer way out would cross whatever the drone is wedged in
  return nearestExit(boxes, n, p, r, skin, 2 * r + skin) || { x, y, z, moved };
}

function overlaps(c, x, y, z, r) {
  return x > c.minX - r && x < c.maxX + r && y > c.minY - r && y < c.maxY + r && z > c.minZ - r && z < c.maxZ + r;
}

function nearestExit(boxes, n, p, r, skin, reach) {
  let best = null, bestD = reach;
  for (let i = 0; i < n; i++) {
    const c = boxes[i];
    if (!overlaps(c, p.x, p.y, p.z, r)) continue;
    const cands = [
      [c.minX - r - skin, p.y, p.z], [c.maxX + r + skin, p.y, p.z], [p.x, c.minY - r - skin, p.z],
      [p.x, c.maxY + r + skin, p.z], [p.x, p.y, c.minZ - r - skin], [p.x, p.y, c.maxZ + r + skin],
    ];
    for (const [x, y, z] of cands) {
      const d = Math.abs(x - p.x) + Math.abs(y - p.y) + Math.abs(z - p.z);
      if (d > bestD) continue;
      let free = true;
      for (let j = 0; j < n && free; j++) if (overlaps(boxes[j], x, y, z, r)) free = false;
      if (free) { best = { x, y, z, moved: true }; bestD = d; }
    }
  }
  return best;
}

/**
 * Contact distance of a sphere with a flat pane, from the centre ray's hit on it: the centre stops r from the
 * plane, measured along the plane normal, so an oblique approach stops farther along the ray than r.
 * @param {number} rayT where the centre ray meets the pane
 * @param {number} r radius
 * @param {number} cosIn |direction . normal|
 * @returns {number} centre travel to the contact (>= 0)
 */
export function paneContact(rayT, r, cosIn) {
  const c = cosIn > 0.05 ? cosIn : 0.05;
  const t = rayT - r / c;
  return t > 0 ? t : 0;
}
