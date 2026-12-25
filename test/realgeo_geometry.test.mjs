// Item 7 (REALGEO) geometry bug regression tests:
// Bridge floating cables, Peak Tram speckled interior, Port stair/barrier clip, Nam Wai laundry/AC clip &
// road kerb crossing T-junction, Ocean Park un-pitted palms / floating stair rails / cliff-overhanging pier,
// HK Central bus shelter inside footbridge stair, and School scStore duplicate inner fascia shadow acne.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bridgeMaterials } from '../src/bridge_real.js';
import * as THREE from 'three';
import { loadMaps } from './helpers/map_harness.mjs';
import { WorldBuilder } from '../src/geo.js';
import { makeMaterials } from '../src/materials.js';
import { OP_LIPS, OP_FURNITURE } from '../src/oceanpark_config.js';
import { oceanparkGround, pairs } from '../src/oceanpark_ground.js';
import { OP_A, OP_AREA_KINDS } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { opSpots } from '../src/oceanpark_spots.js';
import { extent, pointInPoly } from '../src/hk_data.js';
import { villageLayout, distToPolyline } from '../src/namwai_layout.js';

const { MAPS } = await loadMaps();

function stubMats() {
  const tex = () => { const t = new THREE.Texture(); t.clone = () => tex(); return t; };
  const T = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = { map: tex(), normalMap: tex(), orm: tex() })) });
  return makeMaterials(T);
}

function buildMap(key) {
  const wb = new WorldBuilder();
  const M = stubMats();
  const warn = console.warn;
  console.warn = () => {};
  try { MAPS[key].build(wb, M, new Proxy({}, { get: () => null })); } finally { console.warn = warn; }
  return { wb, M };
}

test('bridge: stay cables anchor cleanly into truss bottom chord / arch chord nodes (no mid-air termination)', () => {
  const { wb, M } = buildMap('bridge');
  // Collect all steel geometries from bridge and check stay-cable-sized diagonals (span > 15 m)
  const steelGeos = wb.batches.get(bridgeMaterials(M).steel) || []; // the bridge builds with its own scan-layered copy of the library
  const cables = steelGeos.filter((g) => {
    g.computeBoundingBox();
    const bb = g.boundingBox;
    return bb.max.y > 20 && (bb.max.x - bb.min.x) > 10;
  });
  assert.equal(cables.length, 8, 'expected 8 bridge stay cables');
  for (const g of cables) {
    const bb = g.boundingBox;
    // Lower cables reach down near x = +-4.86 (well inside |x| < 12): their bottom must meet the bottom chord (y <= 1.2)
    const innerX = Math.min(Math.abs(bb.min.x), Math.abs(bb.max.x));
    if (innerX < 10) {
      assert.ok(bb.min.y <= 1.2, `lower stay cable floats above bottom chord: minY=${bb.min.y.toFixed(3)}`);
    } else {
      // Upper cables must anchor on a truss post node (x = +-19.43, y = 6.81)
      assert.ok(Math.abs(innerX - 19.43) < 0.25, `upper stay cable off truss node: innerX=${innerX.toFixed(2)}`);
    }
  }
});

test('peak: tramShell lines the saloon interior with clean painted enamel (no concrete/railing chip speckles)', async () => {
  const { tramShell } = await import('../src/peak_tram_body.js');
  const { peakMaterials } = await import('../src/peak_look.js');
  const wb = new WorldBuilder();
  const P = peakMaterials(stubMats());
  tramShell(wb, P, 55, 16, -17, 11.0, 2.7, 3.35);
  let cleanCeiling = false, cleanBulkhead = false;
  for (const [mat, geos] of wb.batches) {
    const isSpeckled = mat === P.tramCream || (mat.userData?.aoKey || '').includes('painted-railing');
    if (isSpeckled) continue;
    if (!mat.userData?.pkIndoor) continue;
    for (const g of geos) {
      g.computeBoundingBox();
      const bb = g.boundingBox;
      // Interior ceiling lining near y = 16.25 + 2.71 = 18.96 spanning most of car length
      if (bb.min.y > 18.85 && bb.max.y < 19.05 && (bb.max.z - bb.min.z) > 8) cleanCeiling = true;
      // Interior upper end bulkhead lining near z = -17 +- 5.25
      if (bb.min.y > 17.4 && bb.max.y > 18.8 && (bb.max.x - bb.min.x) > 2.0 && (bb.max.z - bb.min.z) < 0.08) cleanBulkhead = true;
    }
  }
  assert.ok(cleanCeiling, 'tramShell must draw a clean indoor-lit enamel ceiling lining');
  assert.ok(cleanBulkhead, 'tramShell must draw clean indoor-lit enamel end bulkhead linings');
});

test('port: zero stair treads overlap any solid prop collider (Jersey barriers clear of stairs)', () => {
  const { wb } = buildMap('port');
  const stairs = wb.colliders.filter((c) => c.stair);
  const props = wb.colliders.filter((c) => !c.stair && !c.bulletPass && (c.maxY - c.minY) > 0.3 && (c.maxY - c.minY) < 3.5);
  const hits = [];
  for (const s of stairs) for (const p of props) {
    const ox = Math.min(s.maxX, p.maxX) - Math.max(s.minX, p.minX);
    const oy = Math.min(s.maxY, p.maxY) - Math.max(s.minY, p.minY);
    const oz = Math.min(s.maxZ, p.maxZ) - Math.max(s.minZ, p.minZ);
    if (ox > 0.02 && oy > 0.01 && oz > 0.02) hits.push([s, p]);
  }
  assert.equal(hits.length, 0, `found ${hits.length} stair-prop collider overlaps on port`);
});

test('namwai: no washing pole/laundry overlaps any AC unit on the same wall face', async () => {
  const { clearOfAC } = await import('../src/namwai_dress.js');
  assert.equal(typeof clearOfAC, 'function', 'namwai_dress must export clearOfAC helper');
  const acs = [{ fi: 1, u0: 1.5, u1: 2.6, y0: 3.1, y1: 4.1 }];
  assert.equal(clearOfAC(1, 2.0, 4.0, 0.85, acs), false, 'pole directly over AC must be rejected');
  assert.equal(clearOfAC(1, 4.5, 4.0, 0.85, acs), true, 'pole well clear of AC must be allowed');
});

test('namwai: road kerbs break cleanly at road intersections instead of crossing asphalt carriageways', () => {
  const L = villageLayout();
  const roads = L.routes.filter((r) => r.width >= 4.5);
  const { wb } = buildMap('namwai');
  let kerbCrossings = 0;
  for (const [mat, geos] of wb.batches) {
    if (!String(mat.name || '').includes('conc')) continue;
    for (const g of geos) {
      const pos = g.attributes.position;
      const idx = g.index;
      if (!pos || !idx) continue;
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
        const mx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
        const my = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
        const mz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
        // Kerb triangles sit right around ground + 0.06..0.16 m near T-junction (-35.7, -3..-0.5)
        if (mx > -38 && mx < -33 && mz > -4.5 && mz < 0.5 && my < 1.2) {
          const inRoad0 = distToPolyline(roads[0].pts, mx, mz) < roads[0].width / 2 - 0.35;
          const inRoad3 = distToPolyline(roads[3].pts, mx, mz) < roads[3].width / 2 - 0.35;
          if (inRoad0 || inRoad3) kerbCrossings++;
        }
      }
    }
  }
  assert.equal(kerbCrossings, 0, `found ${kerbCrossings} kerb triangles crossing the asphalt road at T-junction`);
});

test('oceanpark: cover piers stay on a single terrace (no cliff overhang)', () => {
  const g = oceanparkGround();
  for (const [x, z, sx, sz] of OP_LIPS.piers) {
    const corners = [[x - sx / 2, z - sz / 2], [x + sx / 2, z - sz / 2], [x - sx / 2, z + sz / 2], [x + sx / 2, z + sz / 2]];
    const ys = corners.map(([cx, cz]) => g.groundY(cx, cz));
    assert.ok(Math.max(...ys) - Math.min(...ys) < 0.1, `pier [${x},${z},${sx},${sz}] overhangs terrace edge (ys=${ys})`);
  }
});

test('oceanpark: lip-stair handrails sit on stair edges (not floating outside treads) and palms have tree pits', () => {
  const { wb } = buildMap('oceanpark');
  const g = oceanparkGround();
  // 1. Check lip-stair handrail colliders are within w/2 of stair centre
  for (const s of OP_LIPS.stairs) {
    const rails = wb.colliders.filter((c) => c.bulletPass && c.surface === 'metal' && c.minX > 48 && c.maxX < 56 && Math.abs((c.minZ + c.maxZ) / 2 - s.z) < s.w / 2 + 0.5);
    assert.ok(rails.length >= 2, `expected 2 side rails for lip stair z=${s.z}`);
    for (const r of rails) {
      const dz = Math.abs((r.minZ + r.maxZ) / 2 - s.z);
      assert.ok(dz <= s.w / 2 + 0.01, `lip stair rail floats outside treads: dz=${dz.toFixed(2)} > w/2=${s.w / 2}`);
    }
  }
  // 2. Check the paved promenade palm at (-56.2, 18.5, 9.4) has a soil/kerb tree pit box around it
  let hasPit = false;
  for (const [mat, geos] of wb.batches) {
    for (const g0 of geos) {
      g0.computeBoundingBox();
      const bb = g0.boundingBox;
      if (bb.min.x < -56.0 && bb.max.x > -56.4 && bb.min.z < 9.6 && bb.max.z > 9.2 && bb.min.y >= 18.45 && bb.max.y <= 18.8 && (bb.max.x - bb.min.x) < 2.2) {
        hasPit = true;
      }
    }
  }
  assert.ok(hasPit, 'promenade palm at (-56.2, 18.5, 9.4) must have a stone tree pit');
});

test('hkcentral: zero bus shelters or props overlap footbridge stairs', () => {
  const { wb } = buildMap('hkcentral');
  const stairs = wb.colliders.filter((c) => c.stair);
  const props = wb.colliders.filter((c) => !c.stair && !c.bulletPass && (c.maxY - c.minY) > 0.3 && (c.maxY - c.minY) < 3.5);
  let overlaps = 0;
  for (const s of stairs) for (const p of props) {
    const ox = Math.min(s.maxX, p.maxX) - Math.max(s.minX, p.minX);
    const oy = Math.min(s.maxY, p.maxY) - Math.max(s.minY, p.minY);
    const oz = Math.min(s.maxZ, p.maxZ) - Math.max(s.minZ, p.minZ);
    if (ox > 0.03 && oy > 0.01 && oz > 0.03) overlaps++;
  }
  assert.equal(overlaps, 0, `found ${overlaps} stair-prop collider overlaps on hkcentral`);
});

test('school: scStore low-tier fascia/roof are tier-split so they do not shadow-acne the high-tier fascia', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/school_props.js', import.meta.url), 'utf8');
  const m = src.match(/export function scStore[\s\S]*?\n\}/);
  assert.ok(m, 'scStore found');
  assert.ok(m[0].includes('P.split(P.metalDark)'), 'scStore must tier-split P.metalDark fascia');
  assert.ok(m[0].includes('P.split(P.roof)'), 'scStore must tier-split P.roof top');
});
