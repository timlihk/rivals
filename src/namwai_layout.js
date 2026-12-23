// Layout of the Nam Wai village map derived from the OpenStreetMap data: which buildings stand in the play
// area (and which are only backdrop), the mapped roads and footpaths, the few short connecting paths the
// data does not map, the open stream channel, and the heightfield under it all. Pure functions.
import { namwaiData, orientedBox, polyArea, centroid, clipPolyline, samplePolyline, pointInPoly, distToPolyline, groundAt } from './namwai_geo.js';
import { NW_BOUNDS, NW_GAME as G, KIND } from './namwai_config.js';
import { buildGround } from './namwai_terrain.js';

const touches = (pts, B, pad) => pts.some(([x, z]) => x > B.minX - pad && x < B.maxX + pad && z > B.minZ - pad && z < B.maxZ + pad);

// -> { bounds, houses, backdrop, routes, corridors, nullah, ground }
//   houses: [{ ...building, box, area, cx, cz, small, baseY, front: { x, z, nx, nz }, lowY }]
//   routes: [{ pts, width, kind, steps, road | foot | invented }]   (the mapped ways, clipped to the ground)
//   ground: the raster of src/namwai_terrain.js (heightAt / kindAt / levelAt in metres / kinds)
//   landmarks.worship: the mapped places of worship in the fetched extent (exterior only)
//   data: the decoded OpenStreetMap data (trees, points, barriers, areas, coast, waterways)
//   elev(x, z): the elevation model in metres above the map's y = 0, for everything outside the ground
export function villageLayout() {
  const D = namwaiData(), B = NW_BOUNDS;
  const houses = [], backdrop = [];
  for (const b of D.buildings) {
    const area = Math.abs(polyArea(b.pts)), box = orientedBox(b.pts), [cx, cz] = centroid(b.pts);
    const rec = { ...b, area, box, cx, cz, small: area < 20 };
    if (touches(b.pts, B, 1)) houses.push(rec);
    else if (touches(b.pts, B, 90)) backdrop.push(rec);
  }
  houses.sort((a, b) => a.cx - b.cx);

  // the mapped ways, cut at the edge of the ground
  const clip = { minX: B.minX - G.margin, maxX: B.maxX + G.margin, minZ: B.minZ - G.margin, maxZ: B.maxZ + G.margin };
  const routes = [];
  for (const r of D.roads) for (const pts of clipPolyline(r.pts, clip)) routes.push({ pts, width: r.width || G.roadWidth, kind: KIND.road, steps: true, road: r });
  for (const f of D.footways) {
    if (f.sidewalk || f.crossing) continue;
    for (const pts of clipPolyline(f.pts, clip)) routes.push({ pts, width: G.laneWidth, kind: KIND.lane, steps: true, foot: f });
  }
  for (const h of houses) h.near = nearestRoute(routes, h.cx, h.cz);
  for (const r of connectors(houses, B)) routes.push(r);
  // Village connecting lanes linking the central cluster alleys and the two nullah footbridges
  routes.push(
    { pts: [[-45.0, 25.8], [-38.5, 25.8], [-24.5, 25.8], [-15.5, 23.5], [-5.0, 21.8], [9.5, 22.8], [18.8, 22.8]], width: 2.0, kind: KIND.lane, steps: false, invented: true },
    { pts: [[-54.0, 49.5], [-34.0, 49.5], [-26.0, 49.5], [-16.0, 49.5], [-15.0, 38.0], [-4.5, 42.5], [14.0, 45.0], [28.0, 45.0], [43.0, 42.0]], width: 2.0, kind: KIND.lane, steps: false, invented: true },
    { pts: [[-46.0, 59.5], [-34.0, 59.5], [-26.0, 59.5], [-14.0, 58.0], [10.0, 56.0], [29.0, 54.0]], width: 2.0, kind: KIND.lane, steps: false, invented: true },
  );

  const corridors = routes.map((r) => ({ pts: r.pts, width: r.width, kind: r.kind, steps: r.steps }));
  const N = G.nullah, nullah = { ...N };
  const yards = [...houses.map((h) => ({ pts: h.pts, closed: true, pad: G.yardPad })), ...routes.map((r) => ({ pts: r.pts, closed: false, pad: r.width / 2 + G.yardPad }))];
  const ground = buildGround(B, corridors, [nullah], yards);
  const landmarks = { worship: D.buildings.filter((b) => b.flags & 1).map((b) => ({ ...b, area: Math.abs(polyArea(b.pts)), box: orientedBox(b.pts), cx: centroid(b.pts)[0], cz: centroid(b.pts)[1] })) };

  for (const h of houses) {
    let low = Infinity;
    for (const [x, z] of h.pts) low = Math.min(low, ground.heightAt(x, z));
    h.lowY = low;
    h.front = frontOf(h, ground, houses);
    h.baseY = ground.heightAt(h.front ? h.front.x : h.cx, h.front ? h.front.z : h.cz);
  }
  return { bounds: B, houses, backdrop, routes, corridors, nullah, ground, landmarks, data: D, elev: groundAt };
}

// Nearest point of the mapped routes: { x, z, d, route }.
function nearestRoute(routes, x, z) {
  let best = null, bd = Infinity;
  for (const r of routes) {
    for (const s of samplePolyline(r.pts, 1)) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) { bd = d; best = { x: s.x, z: s.z, d, route: r }; }
    }
  }
  return best;
}

// The side of a house that faces the nearest route, and the point 1.6 m outside the middle of that side:
// the door, at the level of the ground there. -> { x, z, nx, nz } or null (no route near enough)
function frontOf(h, ground, houses) {
  if (!h.near || h.small) return null;
  const c = Math.cos(h.box.ang), s = Math.sin(h.box.ang);
  const dx = h.near.x - h.box.cx, dz = h.near.z - h.box.cz, lx = dx * c + dz * s, lz = -dx * s + dz * c;
  const alongX = Math.abs(lx) >= Math.abs(lz), sg = (alongX ? lx : lz) >= 0 ? 1 : -1, reach = (alongX ? h.box.hw : h.box.hd) + 1.6;
  const nx = alongX ? c * sg : -s * sg, nz = alongX ? s * sg : c * sg;
  const x = h.box.cx + nx * reach, z = h.box.cz + nz * reach;
  if (x < NW_BOUNDS.minX + 1 || x > NW_BOUNDS.maxX - 1 || z < NW_BOUNDS.minZ + 1 || z > NW_BOUNDS.maxZ - 1) return null;
  if (houses.some((o) => o !== h && nearHouse(o, x, z, 0.4))) return null;
  return { x, z, nx, nz };
}

// Short paths the data does not map (invented): one per group of houses standing more than 8 m from a
// mapped road or footpath, from the house nearest the route straight to the route. A path that would run
// through a house is left out.
function connectors(houses, B) {
  const groups = [];
  for (const h of houses) {
    if (h.small || h.cx < B.minX || h.cx > B.maxX || h.cz < B.minZ || h.cz > B.maxZ) continue;
    const g = groups.find((q) => q.some((o) => Math.hypot(o.cx - h.cx, o.cz - h.cz) < G.pathGroup));
    if (g) g.push(h); else groups.push([h]);
  }
  const out = [];
  for (const g of groups) {
    const h = g.reduce((a, b) => (a.near.d <= b.near.d ? a : b));
    if (h.near.d < G.pathMin || h.near.d > G.pathMax) continue;
    const pts = [];
    for (let t = 0; t <= h.near.d; t += 1) {
      const x = h.box.cx + (h.near.x - h.box.cx) * t / h.near.d, z = h.box.cz + (h.near.z - h.box.cz) * t / h.near.d;
      if (houses.some((o) => o !== h && pointInPoly(o.pts, x, z))) { pts.length = 0; break; }
      pts.push([x, z]);
    }
    if (pts.length < 2) continue;
    out.push({ pts, width: G.pathWidth, kind: KIND.lane, steps: false, invented: true });
  }
  return out;
}

// Is (x, z) within r m of a house's oriented box?
export function nearHouse(h, x, z, r) {
  const c = Math.cos(h.box.ang), s = Math.sin(h.box.ang), dx = x - h.box.cx, dz = z - h.box.cz;
  return Math.abs(dx * c + dz * s) < h.box.hw + r && Math.abs(-dx * s + dz * c) < h.box.hd + r;
}
export { distToPolyline };
