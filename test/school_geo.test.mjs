// Geometry pass of Hillside School (src/school_geo_*.js): everything it adds is drawn on the high and ultra tiers
// only and collides with nothing; the skirting stops at the doors; every tread gets its nosing; a skewed desk
// keeps its collider; a cover block keeps the one collider the plain box had.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadMaps } from './helpers/map_harness.mjs';
import { MAPS } from '../src/maps.js';
import { scMaterials } from '../src/school_look.js';
import { schoolBlocks } from '../src/school_blocks.js';
import { scTierCopies } from '../src/school_tier.js';
import { buildGeoPass, geoRoomList } from '../src/school_geo_pass.js';
import { geoMats, skewed } from '../src/school_geo_kit.js';
import { roomTrim, nosings } from '../src/school_geo_trim.js';
import { coverBlock } from '../src/school_geo_out.js';
import { SC_STAIRS, SC_STAIR } from '../src/school_config.js';
import { SC_GEO } from '../src/school_geo_config.js';

let M0 = null;
const orig = MAPS.school.build;
MAPS.school.build = (b, M, ...r) => { M0 = M; return orig(b, M, ...r); };
const { build } = await loadMaps();
const { wb } = build('school');
const P = scMaterials(M0);

function recorder() {
  const out = { geos: [], solids: [] };
  return Object.assign(out, {
    add(m, g) { out.geos.push({ m, g }); return g; },
    box(m, x, y, z, w, h, d, o = {}) { out.geos.push({ m, g: new THREE.BoxGeometry(w, h, d).translate(x, y, z) }); if (o.collide !== false) out.solids.push([x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2]); },
    collider(...c) { out.solids.push(c.slice(0, 6)); return {}; },
  });
}
const bbox = (g) => { g.computeBoundingBox(); return g.boundingBox; };

test('geo pass: drawn on the high and ultra tiers only, no colliders', () => {
  const b = recorder();
  buildGeoPass(b, P, schoolBlocks());
  const hi = new Set(scTierCopies().hi);
  assert.ok(b.geos.length > 500, 'pieces ' + b.geos.length);
  assert.deepEqual(b.solids, []);
  const stray = b.geos.filter(({ m }) => !hi.has(m)).map(({ m }) => m.name || m.type);
  assert.deepEqual([...new Set(stray)], [], 'every finish is a high-tier copy');
});

test('geo pass: the map keeps its collider set', () => {
  assert.equal(wb.colliders.length, 815); // a planter and a bench in front of each court-terrace store
});

test('skirting: nothing low crosses a door opening', () => {
  const blocks = schoolBlocks(), H = geoMats(P), b = recorder();
  roomTrim(b, H, geoRoomList(blocks));
  const doors = blocks.flatMap((k) => k.voids.filter((v) => v[6] === 'door'));
  const low = b.geos.map(({ g }) => bbox(g)).filter((bb) => bb.max.y - bb.min.y < 0.2 && bb.max.y < 12.2);
  // a door void, grown 3 cm through the wall and shrunk 5 cm along it: no low piece may reach into it
  const zone = (d) => (d[1] - d[0] > d[5] - d[4] ? [d[0] + 0.05, d[1] - 0.05, d[4] - 0.03, d[5] + 0.03] : [d[0] - 0.03, d[1] + 0.03, d[4] + 0.05, d[5] - 0.05]);
  for (const d of doors) {
    const [x0, x1, z0, z1] = zone(d);
    for (const bb of low) {
      if (bb.max.y < d[2] - 0.01 || bb.min.y > d[2] + 0.2) continue;
      assert.ok(bb.max.x <= x0 || bb.min.x >= x1 || bb.max.z <= z0 || bb.min.z >= z1, `skirting in door ${d.slice(0, 6)}`);
    }
  }
});

test('nosings: two strips on every tread of every flight', () => {
  const b = recorder();
  nosings(b, geoMats(P));
  const treads = SC_STAIRS.reduce((n, s) => n + Math.round((s[3] - s[2]) / SC_STAIR.rise), 0) + 2 * Math.round(4 / SC_STAIR.rise);
  assert.equal(b.geos.length, 2 * treads);
});

test('skewed: a desk is drawn within a few centimetres of where its collider is', () => {
  const b = recorder(), J = SC_GEO.desk, d = skewed(b, 1, 2, J.dx, J.dz, J.yaw);
  d.box(P.timber, 1, 0.74, 2, 1.2, 0.03, 0.6, { collide: false });
  const bb = bbox(b.geos[0].g), reach = J.dx + 0.6 * Math.abs(Math.sin(J.yaw)) + 0.3 * (1 - Math.cos(J.yaw)) + 0.31 * Math.abs(Math.sin(J.yaw));
  assert.ok(Math.abs(bb.min.x - 0.4) < reach + 1e-6 && Math.abs(bb.max.x - 1.6) < reach + 1e-6, 'x ' + bb.min.x + '..' + bb.max.x);
  assert.equal(b.solids.length, 0, 'the skew passes no collider on');
});

test('coverBlock: the one collider of the plain box, the plain body on the lower tiers', () => {
  const b = recorder();
  coverBlock(b, P, 3, 1.7, 5, 1.6, 3.4, 0.7);
  assert.deepEqual(b.solids.map((s) => s.map((v) => +v.toFixed(6))), [[2.2, 0, 4.65, 3.8, 3.4, 5.35]]);
  const { hi, lo } = scTierCopies();
  assert.ok(lo.includes(b.geos[0].m), 'the plain body is the lower tiers\' copy');
  assert.ok(b.geos.slice(1).every(({ m }) => hi.includes(m)), 'the detailed body is the high tier\'s');
});
