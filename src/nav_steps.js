// Steep stair treads in the navigation grid (src/nav.js, src/destruct_nav.js). Nam Wai's roof stairs have
// 0.25 m treads and 0.3 m risers: the nav's 0.36 m test capsule at a cell centre always meets the tread two
// steps up, so such a flight had no nodes and the bots never climbed it, although a body walks up it (one
// 0.3 m riser at a time, under the 0.42 m step height). A map marks those tread colliders `navStep`.
// A cell centre on the middle of a marked tread is tested with a thinner capsule, and two tread nodes link
// as a walk across the two risers a 0.5 m cell spans. Unmarked colliders keep the plain rules exactly.
export const NAV_STEP = {
  r: 0.2,      // m: test capsule radius on a marked tread (under the 0.25 m tread, so two steps up stay clear)
  inset: 0.3,  // m: the cell centre keeps this far from the tread's ends (nodes run up the middle only)
  walk: 0.65,  // m: rise between two tread nodes that still counts as a walk (two 0.3 m risers)
  low: 0.75,   // m: a marked tread at most this far above a node does not block its test capsule, so the
               // ground at the foot of a flight (which the second tread overhangs) keeps its node
};

// may the marked tread c stay out of the capsule test of a node at height h?
export const stepBelow = (c, h) => !!c.navStep && c.maxY <= h + NAV_STEP.low;

// does the cell centre (x, z) stand on the middle of the marked tread c?
export function onStepMiddle(c, x, z) {
  if (!c.navStep) return false;
  const k = NAV_STEP.inset;
  return c.maxX - c.minX >= c.maxZ - c.minZ ? x - c.minX >= k && c.maxX - x >= k : z - c.minZ >= k && c.maxZ - z >= k;
}

// may two nodes rising dh apart link as a walk? walk: the plain step height; aStep / bStep: tread nodes
export const walkRise = (dh, walk, aStep, bStep) => Math.abs(dh) <= walk || (aStep && bStep && Math.abs(dh) <= NAV_STEP.walk);

// A marked collider's navBridge [ax, ay, az, bx, by, bz] joins the nodes nearest its two points with walk links
// both ways (a stair's last tread and the roof beyond its landing). Run once the grid is linked; the node's
// link run moves to the end of the link arrays, as a patch does (src/destruct_nav.js).
export function addBridges(nav, solids) {
  for (const c of solids) {
    if (!c.navBridge) continue;
    const [ax, ay, az, bx, by, bz] = c.navBridge, a = topStep(nav, ax, ay, az), b = nav.nodeIdAt(bx, by, bz, 2);
    if (a < 0 || b < 0 || a === b) continue;
    linkTo(nav, a, b); linkTo(nav, b, a);
  }
}

// the highest tread node within 1 m of (x, z) and 1 m of height y, or -1
function topStep(nav, x, y, z) {
  const c = nav.cell, k = Math.ceil(1 / c), ix = Math.floor((x - nav.minX) / c), iz = Math.floor((z - nav.minZ) / c);
  let best = -1;
  for (let jz = iz - k; jz <= iz + k; jz++) for (let jx = ix - k; jx <= ix + k; jx++) {
    if (jx < 0 || jz < 0 || jx >= nav.nx || jz >= nav.nz) continue;
    const cc = jz * nav.nx + jx;
    for (let id = nav.cellLo[cc]; id < nav.cellHi[cc]; id++) {
      if (nav.step[id] && Math.abs(nav.nodeH[id] - y) <= 1 && (best < 0 || nav.nodeH[id] > nav.nodeH[best])) best = id;
    }
  }
  return best;
}

function linkTo(nav, n, m) {
  const lo = nav.linkLo[n], hi = nav.linkHi[n], start = nav.linkTop;
  for (let k = lo; k < hi; k++) if (nav.linkTo[k] === m) return;
  for (let k = lo; k < hi; k++) nav.addLink(nav.linkTo[k], nav.linkFlags[k]);
  nav.addLink(m, 0);
  nav.linkLo[n] = start; nav.linkHi[n] = nav.linkTop;
}
