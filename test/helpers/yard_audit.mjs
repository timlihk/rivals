// The practice yard measured on a built map (test/practice_yard_maps.test.mjs; `node test/helpers/yard_audit.mjs`
// prints the table). For every point a blue life can start at, the yard is laid out with the game's own probe
// (src/practice_yard.js yardProbe) and each target is then checked independently against the map's colliders and
// its nav grid: room for a body, walkable ground of the main area, in the player's view, a walk with nothing in it.
import './map_harness.mjs';

const { loadMaps } = await import('./map_harness.mjs');
const { teamSpawnSet } = await import('../../src/maps.js');
const { teamCentre } = await import('../../src/spawn_forward.js');
const { spawnYaw, freeAhead } = await import('../../src/spawn_facing.js');
const { yardLayout, yardProbe, yardStart, layoutScore } = await import('../../src/practice_yard.js');
const { YARD } = await import('../../src/config_practice.js');
const { PLAYER } = await import('../../src/config.js');

const EYE = 1.6, STEP = 0.5; // m: the eye of the probe; spacing of the samples along a walk
const R = PLAYER.radius, H = PLAYER.height;

// a body's own room at (x, y, z): the capsule box just above the ground
// (from just over the lip a foot crosses without noticing: sloping lanes are built of thin slabs)
const LIP = 0.15;
const roomAt = (ph, x, y, z) => ph.boxFree(x, y + LIP, z, R, H - LIP);

// main-area nav node within one cell and half a metre of height
function onNav(nav, x, y, z) {
  const id = nav.nodeIdAt(x, y, z, 1);
  return id >= 0 && !!nav.main[id] && Math.abs(nav.nodeH[id] - y) <= 0.5;
}

function walkFaults(ph, post) {
  const out = [], len = Math.hypot(post.bx - post.ax, post.bz - post.az), n = Math.ceil(len / STEP);
  let last = null;
  for (let i = 0; i <= n; i++) {
    const k = i / n, x = post.ax + (post.bx - post.ax) * k, z = post.az + (post.bz - post.az) * k;
    const y = ph.groundY(x, post.y + 1, z);
    if (Math.abs(y - post.y) > 0.6 || (last !== null && Math.abs(y - last) > PLAYER.stepHeight + 0.02)) out.push(`walk leaves its ground at ${x.toFixed(1)}, ${z.toFixed(1)} (${y.toFixed(2)} against ${post.y.toFixed(2)})`);
    else if (!roomAt(ph, x, y, z)) out.push(`walk passes through something at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    last = y;
  }
  return out;
}

// -> [{ key, at, yaw, moved, score, posts, walkers, free, faults: [text] }] for every blue start point of a built map
export function auditYard(built) {
  const { map, physics: ph, nav } = built, set = teamSpawnSet(map, 0), aim = teamCentre(map, 1, teamSpawnSet), flex = new Set(set.flex);
  const yawOf = (p) => spawnYaw(ph, map, p, aim, map.yawA);
  const starts = set.points.map((p) => ({ x: p[0], y: p[1], z: p[2], yaw: yawOf(p) }));
  return set.points.map((p, i) => {
    const L = yardStart({ x: p[0], y: p[1], z: p[2] }, yawOf(p), starts, (o, a) => yardLayout(o, a, yardProbe(ph, o, nav)));
    const origin = L.origin, faults = [];
    if (L.posts.length < YARD.minPosts) faults.push(`only ${L.posts.length} targets found a post`);
    L.posts.forEach((q, k) => {
      const tag = `target ${k + 1} at ${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)}`;
      if (!roomAt(ph, q.x, q.y, q.z)) faults.push(tag + ' stands inside something');
      if (!onNav(nav, q.x, q.y, q.z)) faults.push(tag + ' is not on walkable ground');
      if (Math.abs(ph.groundY(q.x, q.y + 1, q.z) - q.y) > 0.05) faults.push(tag + ' is not on its ground');
      if (!ph.los(origin.x, origin.y + EYE, origin.z, q.x, q.y + 1.2, q.z) || !ph.los(origin.x, origin.y + EYE, origin.z, q.x, q.y + EYE, q.z)) faults.push(tag + ' is hidden from the start');
      const fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw), dx = q.x - origin.x, dz = q.z - origin.z;
      if ((dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1) < Math.cos((35 * Math.PI) / 180)) faults.push(tag + ' is not ahead of the player');
      if (q.walk > 0) for (const f of walkFaults(ph, q)) faults.push(tag + ': ' + f);
    });
    const free = freeAhead(ph, origin.x, origin.y + EYE, origin.z, L.yaw, map.bounds);
    if (L.posts.length && free < YARD.minDist) faults.push(`the player starts ${free.toFixed(1)} m from a wall`);
    return { key: (flex.has(i) ? 'flex' : 'main') + i, at: p, yaw: L.yaw, moved: L.moved, score: layoutScore(origin, L.posts), posts: L.posts.length, walkers: L.posts.filter((q) => q.walk > 0).length, free, faults: [...new Set(faults)] };
  });
}

if (process.argv[1] && process.argv[1].endsWith('yard_audit.mjs')) {
  const { MAP_ORDER, build } = await loadMaps();
  const only = process.argv.slice(2);
  for (const key of MAP_ORDER.filter((k) => !only.length || only.includes(k))) {
    const rows = auditYard(build(key));
    const bad = rows.filter((r) => r.faults.length);
    process.stdout.write(`${key}: ${rows.length} starts, moved ${rows.filter((r) => r.moved).length}, posts ${rows.map((r) => r.posts).join(' ')}, walkers ${rows.map((r) => r.walkers).join(' ')}, clear ahead ${rows.map((r) => r.free.toFixed(0)).join(' ')} m, ${bad.length} with faults\n`);
    for (const r of bad) process.stdout.write(`  ${r.key} (${r.at.join(', ')}): ${r.faults.join('; ')}\n`);
  }
}
