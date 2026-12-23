// The jointed face skin of the Peak's rock cuts: it wraps each footprint as one closed strip, stays inside
// it, is coarser on the tablet tier, and the planting height follows the mesh on the crest. Every open
// edge of the mesh must be the buried foot, the crest core's rim, or the skin's own inner loop where it
// dives under the core; anything else is a hole in the rock.
import test from 'node:test';
import assert from 'node:assert/strict';

const { craggyMass, craggyY, SKIN } = await import('../src/peak_rock.js');

// the six rock-cut ridges of src/peak_terrain.js: x0, x1, z0, z1, baseY, crestY
const RIDGES = [[-88, -56, -56, -36, 16, 22.5], [-56, -24, -56, -28, 16, 23.5], [-18, -8, -56, -28, 16, 23.0],
  [8, 18, -56, -28, 16, 23.0], [24, 48, -56, -28, 16, 23.0], [62, 84, -56, -36, 16, 22.5]];
const seedOf = ([x0, , z0]) => Math.abs(x0 * 0.37 + z0 * 0.11);
const C0 = SKIN.core + SKIN.crest;   // the crest core's own rectangle stands this far in from the footprint

// Edges used by one triangle only, as pairs of positions (quantised to 2 mm so shared vertices meet).
function openEdges(g) {
  const p = g.attributes.position.array, ix = g.index.array;
  const key = (v) => `${Math.round(p[v * 3] * 500)},${Math.round(p[v * 3 + 1] * 500)},${Math.round(p[v * 3 + 2] * 500)}`;
  const edges = new Map();
  for (let t = 0; t < ix.length; t += 3) {
    const tri = [key(ix[t]), key(ix[t + 1]), key(ix[t + 2])];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], e = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(e, (edges.get(e) || 0) + 1);
    }
  }
  return [...edges].filter(([, n]) => n === 1).map(([e]) => e.split('|').map((s) => s.split(',').map((v) => v / 500)));
}

function skinHoles(g, r) {
  const [x0, x1, z0, z1, baseY, crestY] = r, seed = seedOf(r), e = 0.011;
  const y = g.attributes.position.array;
  let yMin = Infinity;
  for (let i = 1; i < y.length; i += 3) yMin = Math.min(yMin, y[i]);
  const inset = (v) => Math.min(v[0] - x0, x1 - v[0], v[2] - z0, z1 - v[2]);
  const under = (v) => v[1] < craggyY(x0, x1, z0, z1, baseY, crestY, seed, v[0], v[2]) - 0.2;
  const holes = [];
  for (const [a, b] of openEdges(g)) {
    const atFoot = a[1] < yMin + e && b[1] < yMin + e;
    const onRim = Math.abs(inset(a) - C0) < e && Math.abs(inset(b) - C0) < e;
    const buried = inset(a) > C0 + e && inset(b) > C0 + e && under(a) && under(b);
    if (!atFoot && !onRim && !buried) holes.push(`${a} -> ${b}`);
  }
  return holes;
}

// Height of the mesh above (x, z): the highest triangle whose plan covers the point.
function surfaceY(g, x, z) {
  const p = g.attributes.position.array, ix = g.index.array;
  let best = -Infinity;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const den = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
    if (Math.abs(den) < 1e-12) continue;
    const l1 = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / den;
    const l2 = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / den, l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    best = Math.max(best, l1 * p[a + 1] + l2 * p[b + 1] + l3 * p[c + 1]);
  }
  return best;
}

test('peak rock skin: every ridge is one closed strip inside its footprint, with no holes', () => {
  for (const r of RIDGES) {
    const [x0, x1, z0, z1, baseY, crestY] = r, g = craggyMass(x0, x1, z0, z1, baseY, crestY, seedOf(r)), p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      assert.ok(Number.isFinite(p[i]) && Number.isFinite(p[i + 1]) && Number.isFinite(p[i + 2]), 'vertex is not finite');
      assert.ok(p[i] >= x0 - 1e-6 && p[i] <= x1 + 1e-6 && p[i + 2] >= z0 - 1e-6 && p[i + 2] <= z1 + 1e-6, 'vertex outside the footprint');
      assert.ok(p[i + 1] <= crestY + 1.5, 'vertex above the crest');
    }
    const holes = skinHoles(g, r);
    assert.equal(holes.length, 0, `ridge ${x0}..${x1}: ${holes.length} open edges, e.g. ${holes.slice(0, 3).join(' ; ')}`);
  }
});

test('peak rock skin: the tablet tier keeps the structure with fewer triangles and no holes', () => {
  const r = RIDGES[3], [x0, x1, z0, z1, baseY, crestY] = r, seed = seedOf(r);
  const high = craggyMass(x0, x1, z0, z1, baseY, crestY, seed).index.count / 3;
  globalThis.__game = { qualityLevel: 'tablet' };
  let g;
  try { g = craggyMass(x0, x1, z0, z1, baseY, crestY, seed); } finally { delete globalThis.__game; }
  const lite = g.index.count / 3;
  assert.ok(lite < high * 0.8, `tablet tier ${lite} triangles against ${high}`);
  assert.equal(skinHoles(g, r).length, 0, 'tablet tier has holes');
  assert.equal(craggyMass(x0, x1, z0, z1, baseY, crestY, seed).index.count / 3, high, 'tier is read per call');
});

test('peak rock skin: the planting height follows the mesh on the crest', () => {
  for (const r of RIDGES) {
    const [x0, x1, z0, z1, baseY, crestY] = r, seed = seedOf(r), g = craggyMass(x0, x1, z0, z1, baseY, crestY, seed);
    for (let x = x0 + 4.5; x <= x1 - 4.5; x += 1.7) for (let z = z0 + 4.5; z <= z1 - 4.5; z += 1.7) {
      const plant = craggyY(x0, x1, z0, z1, baseY, crestY, seed, x, z), mesh = surfaceY(g, x, z);
      assert.ok(Math.abs(plant - mesh) < 0.8, `planting height ${plant.toFixed(2)} against mesh ${mesh.toFixed(2)} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      assert.ok(plant > baseY + 3.6, 'rock below the top of the toe collider');
    }
  }
});
