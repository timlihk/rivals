// The Hong Kong Central pipeline's rules and the map's generated exteriors: the shared OpenStreetMap
// helpers (tools/hk-map-osm.mjs), the decoded data and geometry helpers (src/hk_data.js), the tag -> exterior
// mapping (src/hk_look.js) and the roof builder (src/hk_roof.js). Pure modules, no WebGL.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ORIGIN, SHIFT, project, heightOf, shareCovered, planOutline, findDuplicates, levelTops, roofDebug, area, centroid, pointIn, simplify, simplifyRing, LEVEL_H } from '../tools/hk-map-osm.mjs';
import { hkData, splitName, extent, pointInPoly, polyArea, rectCover, subtractRect, subtractAll, polyLength, samplePolyline, offsetPolyline, BF } from '../src/hk_data.js';
import { clipPolylineInside } from '../src/map_geo.js';
import { lookOf, describeLook, srgb } from '../src/hk_look.js';
import { eraOf } from '../src/era.js';
import { addRoof, obb } from '../src/hk_roof.js';
import { STYLE, USE, HK_USE, HK_MATERIAL, HK_TYPE_STYLE, HK_ERA, HK_ROOF_MATERIAL, HK_BOUNDS } from '../src/hk_config.js';
import { ERAS } from '../src/namwai_house_tune.js';

const sq = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const LOOK = { type: '', colour: null, material: '', roofShape: '', roofColour: null, roofMaterial: '', roofH: null, roofDir: null, year: null, levels: null, roofLevels: null, architecture: '', use: '', roofOrientation: '' };
const bld = (over = {}, pts = sq(0, 0, 20, 20)) => ({ id: 1, h: 40, min: 0, flags: 0, pts, look: { ...LOOK, ...(over.look || {}) }, ...over, look: { ...LOOK, ...(over.look || {}) } });
const part = (pts, tags) => ({ pts, tags });

// ------------------------------------------------------------------ projection
test('project: the origin lands on the shift and distances are kept', () => {
  const [x, z] = project(ORIGIN.lat, ORIGIN.lon);
  assert.ok(Math.abs(x - SHIFT.x) < 1e-6 && Math.abs(z - SHIFT.z) < 1e-6);
  // 100 m north and 100 m east of the origin: still 100 m apart in the map frame
  const a = project(ORIGIN.lat, ORIGIN.lon), n = project(ORIGIN.lat + 100 / 111320, ORIGIN.lon), e = project(ORIGIN.lat, ORIGIN.lon + 100 / (111320 * Math.cos(ORIGIN.lat * Math.PI / 180)));
  assert.ok(Math.abs(Math.hypot(n[0] - a[0], n[1] - a[1]) - 100) < 0.5);
  assert.ok(Math.abs(Math.hypot(e[0] - a[0], e[1] - a[1]) - 100) < 0.5);
  // +z is south: north of the origin is the smaller z
  assert.ok(n[1] < a[1]);
});

// ------------------------------------------------------------------ heights
test('heightOf: height tag, else levels, else a default by footprint size', () => {
  assert.deepEqual(heightOf({ height: '84' }, 100), { h: 84, min: 0, assumed: false });
  assert.deepEqual(heightOf({ 'building:levels': '20' }, 100), { h: 20 * LEVEL_H, min: 0, assumed: false });
  assert.deepEqual(heightOf({ height: '12,5', min_height: '4' }, 100), { h: 12.5, min: 4, assumed: false });
  assert.deepEqual(heightOf({ 'building:levels': '10', 'building:min_level': '2' }, 100), { h: 36, min: 2 * LEVEL_H, assumed: false });
  assert.deepEqual(heightOf({ building: 'roof' }, 100), { h: 4.5, min: 0, assumed: true });
  assert.equal(heightOf({}, 3000).h, 70);
  assert.equal(heightOf({}, 1500).h, 55);
  assert.equal(heightOf({}, 600).h, 38);
  assert.equal(heightOf({}, 200).h, 24);
  assert.equal(heightOf({}, 20).h, 10);
  assert.equal(heightOf({}, 20).assumed, true);
  // a level count never makes a building lower than one storey
  assert.equal(heightOf({ 'building:levels': '0.5' }, 100).h, 3);
});

// ------------------------------------------------------------------ outline / parts
test('shareCovered: the share of an outline its parts stand on', () => {
  const out = sq(0, 0, 20, 20);
  assert.equal(shareCovered(out, [part(sq(0, 0, 20, 20), {})]), 1);
  assert.equal(shareCovered(out, [part(sq(30, 30, 40, 40), {})]), 0);
  const half = shareCovered(out, [part(sq(0, 0, 10, 20), {})]);
  assert.ok(half > 0.45 && half < 0.55, 'half covered: ' + half);
  // parts that overlap each other must not count twice
  const over = shareCovered(out, [part(sq(0, 0, 15, 20), {}), part(sq(5, 0, 20, 20), {})]);
  assert.ok(over > 0.95 && over <= 1, 'overlapping parts: ' + over);
});

test('planOutline: parts that cover the outline and reach the ground replace it', () => {
  const own = { h: 100, min: 0, assumed: false }, pts = sq(0, 0, 20, 20);
  assert.equal(planOutline(own, pts, [part(sq(0, 0, 20, 20), { height: '100' })]), null);
});

test('planOutline: parts that cover the outline but start above it leave a base', () => {
  const own = { h: 100, min: 0, assumed: false }, pts = sq(0, 0, 20, 20);
  const plan = planOutline(own, pts, [part(sq(0, 0, 20, 20), { height: '100', min_height: '12' })]);
  assert.equal(plan.base, true);
  assert.equal(plan.podium, true);
  assert.equal(plan.h, 12, 'the base stops under the lowest part');
});

test('planOutline: parts that leave room keep the outline as the podium', () => {
  const own = { h: 18, min: 0, assumed: false }, pts = sq(0, 0, 20, 20);
  const plan = planOutline(own, pts, [part(sq(2, 2, 18, 18), { height: '90' })]);
  assert.equal(plan.podium, true);
  assert.equal(plan.base, false);
  assert.equal(plan.h, 18);
});

test('planOutline: a podium never rises above the lowest roof of its parts', () => {
  const pts = sq(0, 0, 20, 20), inner = [part(sq(2, 2, 18, 18), { height: '90' }), part(sq(2, 2, 10, 10), { height: '125' })];
  // tagged higher than its tallest part
  assert.equal(planOutline({ h: 210, min: 0, assumed: false }, pts, inner).h, 89.5);
  // no height at all: an assumed height must not bury the real massing either
  assert.equal(planOutline({ h: 100, min: 0, assumed: true }, pts, inner).h, 89.5);
  // the cap only ever lowers: an assumed height already below the lowest part roof is left alone
  assert.equal(planOutline({ h: 70, min: 0, assumed: true }, pts, inner).h, 70);
  // a podium that is lower than its parts keeps its own height
  assert.equal(planOutline({ h: 18, min: 0, assumed: false }, pts, inner).h, 18);
  // the lowest roof of the parts is what caps it, not the tallest
  const low = [part(sq(2, 2, 18, 18), { height: '30' }), part(sq(2, 2, 10, 10), { height: '125' })];
  assert.equal(planOutline({ h: 210, min: 0, assumed: false }, pts, low).h, 29.5);
});

test('planOutline: a podium with no parts at all is not planned', () => {
  const plan = planOutline({ h: 10, min: 0, assumed: false }, sq(0, 0, 20, 20), [part(sq(40, 40, 50, 50), { height: '30' })]);
  assert.equal(plan.podium, true);
  assert.equal(plan.h, 10, 'nothing stands on it, so it keeps its own height');
});

// ------------------------------------------------------------------ duplicates and level tops
test('findDuplicates: the same footprint at the same height keeps the better tagged copy', () => {
  const pts = sq(0, 0, 20, 20);
  const items = [
    { pts, tags: { height: '124' }, h: 124, min: 0 },
    { pts, tags: { height: '124', 'roof:material': 'concrete', 'building:levels': '30' }, h: 124, min: 0 },
  ];
  assert.deepEqual([...findDuplicates(items)], [0]);
});

test('findDuplicates: different heights, or a footprint that is only inside another, are both kept', () => {
  const pts = sq(0, 0, 20, 20);
  assert.equal(findDuplicates([{ pts, tags: {}, h: 40, min: 0 }, { pts, tags: {}, h: 44, min: 0 }]).size, 0);
  assert.equal(findDuplicates([{ pts, tags: {}, h: 40, min: 0 }, { pts: sq(2, 2, 18, 18), tags: {}, h: 40, min: 0 }]).size, 0);
  assert.equal(findDuplicates([{ pts, tags: {}, h: 40, min: 0 }, { pts, tags: {}, h: 40, min: 12 }]).size, 0);
});

test('levelTops: a polygon inside another with the same top pushes the container down one step per level', () => {
  const items = [
    { pts: sq(0, 0, 20, 20), tags: {}, h: 40, min: 0 },
    { pts: sq(2, 2, 18, 18), tags: {}, h: 40, min: 0 },
    { pts: sq(4, 4, 16, 16), tags: {}, h: 40, min: 0 },
  ];
  const drop = levelTops(items);
  assert.equal(drop.get(0), 2);
  assert.equal(drop.get(1), 1);
  assert.equal(drop.has(2), false, 'the innermost polygon stays on top');
});

test('levelTops: tops that differ by more than 0.3 m are left alone', () => {
  const items = [{ pts: sq(0, 0, 20, 20), tags: {}, h: 40, min: 0 }, { pts: sq(2, 2, 18, 18), tags: {}, h: 41, min: 0 }];
  assert.equal(levelTops(items).size, 0);
});

// ------------------------------------------------------------------ roof debug colours
test('roofDebug: roof:colour as written, else one colour per roof:material, else magenta', () => {
  assert.deepEqual(roofDebug({ 'roof:colour': '#B0D0C0' }), { colour: '#b0d0c0', src: 'colour' });
  assert.deepEqual(roofDebug({ 'roof:colour': '#abc' }), { colour: '#aabbcc', src: 'colour' });
  assert.deepEqual(roofDebug({ 'roof:colour': 'white' }), { colour: '#ffffff', src: 'colour' });
  assert.deepEqual(roofDebug({ 'roof:colour': 'silver' }), { colour: '#c0c0c0', src: 'colour' });
  assert.deepEqual(roofDebug({ 'roof:material': 'grass' }), { colour: '#4caf50', src: 'material' });
  assert.deepEqual(roofDebug({ 'roof:colour': 'mauve', 'roof:material': 'glass' }), { colour: '#35c4e0', src: 'material' });
  assert.deepEqual(roofDebug({}), { colour: '#ff00ff', src: 'none' });
  assert.deepEqual(roofDebug({ 'roof:material': 'unobtainium' }), { colour: '#ff00ff', src: 'none' });
});

// ------------------------------------------------------------------ geometry
test('area / centroid / pointIn', () => {
  assert.equal(area(sq(0, 0, 10, 4)), 40);
  assert.deepEqual(centroid(sq(0, 0, 10, 4)), [5, 2]);
  assert.equal(pointIn(sq(0, 0, 10, 4), 5, 2), true);
  assert.equal(pointIn(sq(0, 0, 10, 4), 15, 2), false);
});

test('simplify: collinear points go, corners stay', () => {
  const line = [[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]];
  assert.deepEqual(simplify(line, 0.35), [[0, 0], [10, 0], [10, 10]]);
  // a corner further than the tolerance from the chord survives
  const ring = [[0, 0], [10, 0], [10, 10], [5, 10.6], [0, 10]];
  assert.equal(simplifyRing(ring, 0.35).length, 5);
  assert.equal(simplifyRing(ring, 1).length, 4);
});

// ------------------------------------------------------------------ the decoded data
test('hkData: every building has an OSM id, a look row and a closed footprint', () => {
  const D = hkData();
  assert.equal(D.buildings.length, D.buildings.filter((b) => /^w\d+$|^r\d+$/.test(b.osm)).length);
  assert.equal(new Set(D.buildings.map((b) => b.osm)).size, D.buildings.length, 'ids are unique');
  for (const b of D.buildings) {
    assert.ok(b.pts.length >= 3 && b.pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), b.osm + ' has points');
    assert.ok(b.h > 0 && b.min >= 0 && b.h > b.min, b.osm + ' height ' + b.h + '/' + b.min);
    assert.ok(b.look && typeof b.look.type === 'string', b.osm + ' has a look row');
  }
  assert.ok(D.roads.length > 0 && D.footways.length > 0 && D.tram.length > 0 && D.areas.length > 0 && D.points.length > 0);
  assert.equal(hkData(), D, 'the decoded data is cached');
});

test('hkData: the mapped mall with the grass roof keeps its tags', () => {
  const b = hkData().buildings.find((q) => q.osm === 'w42293788');
  assert.ok(b, 'w42293788 is in the data');
  assert.equal(b.look.use, 'mall');
  assert.equal(b.look.roofMaterial, 'grass');
  assert.equal(b.look.material, 'concrete');
  assert.equal(b.look.colour, 0xddd5cc);
  const look = lookOf(b);
  assert.equal(look.use, 'shop', 'a mall is a shop front, not a hotel front');
  assert.equal(look.tagged.colour, true);
  assert.equal(look.tagged.material, true);
  assert.equal(look.inferred, false);
  assert.deepEqual(look.wall, srgb(0xddd5cc));
  assert.deepEqual(look.roof.colour, HK_ROOF_MATERIAL.grass);
});

test('splitName: the bilingual street names split into their two halves', () => {
  assert.deepEqual(splitName('德輔道中 Des Voeux Road Central'), { zh: '德輔道中', en: 'Des Voeux Road Central' });
  assert.deepEqual(splitName('Chater Road'), { zh: '', en: 'Chater Road' });
  assert.deepEqual(splitName(''), { zh: '', en: '' });
});

// ------------------------------------------------------------------ geometry helpers
test('extent / pointInPoly / polyArea', () => {
  assert.deepEqual(extent(sq(-2, -3, 4, 5)), { x0: -2, x1: 4, z0: -3, z1: 5 });
  assert.equal(pointInPoly(sq(0, 0, 10, 4), 9.9, 3.9), true);
  assert.equal(pointInPoly(sq(0, 0, 10, 4), -0.1, 2), false);
  assert.equal(Math.abs(polyArea(sq(0, 0, 10, 4))), 40);
  assert.equal(polyArea(sq(0, 0, 10, 4)), -polyArea(sq(0, 0, 10, 4).reverse()), 'the sign follows the winding');
});

test('rectCover: a cell-aligned square is one rectangle, a triangle is covered to within a cell', () => {
  assert.deepEqual(rectCover(sq(0, 0, 10, 10), 0.5, { minX: -5, maxX: 15, minZ: -5, maxZ: 15 }), [[0, 0, 10, 10]]);
  const tri = [[0, 0], [10, 0], [0, 10]], rects = rectCover(tri, 0.5, { minX: -5, maxX: 15, minZ: -5, maxZ: 15 });
  const covered = rects.reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0);
  assert.ok(Math.abs(covered - 50) < 4, 'covered ' + covered);
  for (const r of rects) assert.ok(r[2] > r[0] && r[3] > r[1]);
  assert.equal(rectCover(sq(40, 40, 50, 50), 0.5, { minX: -5, maxX: 15, minZ: -5, maxZ: 15 }).length, 0, 'outside the clip');
});

test('subtractRect / subtractAll: the area left is the area minus the holes', () => {
  const r = [0, 0, 10, 10], hole = [2, 2, 4, 4];
  const out = subtractRect(r, hole);
  assert.equal(out.reduce((s, q) => s + (q[2] - q[0]) * (q[3] - q[1]), 0), 96);
  assert.deepEqual(subtractRect(r, [20, 20, 30, 30]), [r]);
  assert.deepEqual(subtractRect(r, r), []);
  const two = subtractAll([r], [hole, [6, 6, 8, 8]]);
  assert.equal(two.reduce((s, q) => s + (q[2] - q[0]) * (q[3] - q[1]), 0), 92);
});

test('samplePolyline / offsetPolyline / clipPolyline / polyLength', () => {
  const line = [[0, 0], [10, 0]];
  assert.equal(polyLength(line), 10);
  assert.deepEqual(samplePolyline(line, 2).map((p) => p.x), [0, 2, 4, 6, 8, 10]);
  assert.deepEqual(samplePolyline(line, 2, 1).map((p) => p.x), [1, 3, 5, 7, 9]);
  assert.deepEqual(offsetPolyline(line, 2), [[0, 2], [10, 2]], 'a positive offset is to the right of travel');
  assert.deepEqual(clipPolylineInside([[0, 0], [5, 0], [15, 0], [20, 0]], { minX: 4, maxX: 16, minZ: -1, maxZ: 1 }), [[[5, 0], [15, 0]]]);
});

// ------------------------------------------------------------------ tag -> exterior
test('lookOf: a tagged building uses its tags and is not marked inferred', () => {
  const look = lookOf(bld({ id: 7, h: 84, look: { type: 'office', colour: 0xdbd0bd, material: 'concrete', levels: 22, roofMaterial: 'concrete' } }));
  assert.equal(look.style, 'ribbon');
  assert.equal(look.styleId, STYLE.ribbon);
  assert.match(look.why, /building:material=concrete/);
  assert.deepEqual(look.wall, srgb(0xdbd0bd));
  assert.equal(look.floorWhy, 'building:levels=22');
  assert.ok(look.floorH >= 2.9 && look.floorH <= 5.2);
  assert.equal(look.inferred, false);
  assert.deepEqual([look.tagged.colour, look.tagged.material, look.tagged.levels, look.tagged.roofColour, look.tagged.type], [true, true, true, true, true]);
});

test('lookOf: a building with no appearance tag is the district usual look and is marked inferred', () => {
  const look = lookOf(bld({ id: 3, h: 40, look: {} }));
  assert.equal(look.inferred, true);
  assert.match(look.why, /inferred from height/);
  assert.ok(['glass', 'ribbon', 'punched'].includes(look.style));
  assert.equal(look.tagged.colour, false);
  assert.equal(look.use, 'none');
});

test('lookOf: material, type, era and the roof flag each decide the facade', () => {
  assert.equal(lookOf(bld({ look: { material: 'glass' } })).style, 'glass');
  assert.equal(lookOf(bld({ look: { material: 'brick' } })).style, 'punched');
  assert.equal(lookOf(bld({ look: { type: 'church' } })).style, 'stone');
  assert.equal(lookOf(bld({ look: { type: 'apartments' } })).style, 'punched');
  assert.equal(lookOf(bld({ h: 30, look: { year: 1855 } })).style, 'stone');
  assert.equal(lookOf(bld({ h: 30, look: { year: 1990 } })).style, 'ribbon');
  assert.equal(lookOf(bld({ flags: BF.roof, look: { type: 'roof' } })).style, 'roof');
  // too low for windows
  assert.equal(lookOf(bld({ h: 4, look: { material: 'concrete' } })).style, 'roof');
});

test('lookOf: storey height follows the mapped levels and the roof takes the tagged form', () => {
  const look = lookOf(bld({ h: 40, look: { levels: 10, roofShape: 'gabled', roofH: 4, roofColour: 0x706561 } }));
  assert.equal(look.roof.shape, 'gabled');
  assert.equal(look.roof.h, 4);
  assert.equal(look.roof.tagged, true);
  assert.deepEqual(look.roof.colour, srgb(0x706561));
  assert.ok(Math.abs(look.floorH - 36 / 10) < 1e-9, 'the roof storeys are not counted as floors');
  // a shape without a roof:height gets the usual proportion of the smaller side
  assert.ok(lookOf(bld({ h: 40, look: { roofShape: 'gabled' } }, sq(0, 0, 20, 8))).roof.h > 0);
  assert.equal(lookOf(bld({ h: 40, look: {} })).roof.shape, 'flat');
});

test('lookOf: the hk attribute is style + 8 * use, and every use class is a known one', () => {
  for (const [k, v] of Object.entries(HK_USE)) assert.ok(USE[v] !== undefined, k + ' -> ' + v);
  const look = lookOf(bld({ look: { use: 'restaurant' } }));
  assert.equal(look.use, 'food');
  assert.equal(look.s[0], STYLE[look.style] + 8 * USE.food);
  assert.equal(lookOf(bld({ look: {} })).s[0], STYLE[lookOf(bld({ look: {} })).style]);
});

test('lookOf: every material, type and roof material in the tables resolves', () => {
  for (const [k, v] of Object.entries(HK_MATERIAL)) assert.ok(STYLE[v.style] !== undefined, k);
  for (const [k, v] of Object.entries(HK_TYPE_STYLE)) assert.ok(STYLE[v] !== undefined, k);
  for (const k of Object.keys(HK_ROOF_MATERIAL)) assert.equal(HK_ROOF_MATERIAL[k].length, 3, k);
  assert.deepEqual(HK_ERA.map((e) => e.name), eraOf(HK_ERA, 1850) ? HK_ERA.map((e) => e.name) : []);
  assert.equal(eraOf(HK_ERA, 1850).name, 'pre1940');
  assert.equal(eraOf(HK_ERA, 1960).name, '1940-1975');
  assert.equal(eraOf(HK_ERA, 1990).name, '1975-2000');
  assert.equal(eraOf(HK_ERA, 2020).name, 'post2000');
  // the village's own table reads through the same rule (src/namwai_look.js)
  assert.equal(eraOf(ERAS, 1990), ERAS.filter((e) => 1990 >= e.from).pop());
  assert.equal(eraOf(ERAS, 1850), ERAS[0]);
});

test('lookOf: every building in the data gets a usable exterior', () => {
  const rows = hkData().buildings.map((b) => lookOf(b));
  for (const r of rows) {
    assert.ok(STYLE[r.style] !== undefined, r.style);
    assert.ok(USE[r.use] !== undefined, r.use);
    assert.ok(r.wall.length === 3 && r.wall.every((v) => v >= 0 && v <= 1), 'wall colour ' + r.wall);
    assert.ok(r.floorH > 0 && r.roof.h >= 0, 'storey / roof height');
    assert.ok(r.roof.colour.every((v) => v >= 0 && v <= 1), 'roof colour');
  }
  const tagged = rows.filter((r) => !r.inferred).length;
  assert.ok(tagged > rows.length * 0.6, 'most of Central is tagged: ' + tagged + ' of ' + rows.length);
});

test('describeLook: the table lines name the source of every choice', () => {
  const d = describeLook(lookOf(bld({ look: { material: 'glass', colour: 0xdbd0bd, use: 'mall' } })));
  assert.match(d.facade, /glass \+ shop front/);
  assert.match(d.colour, /^#dbd0bd tagged$/);
  assert.match(d.storey, /m \(style\)$/);
  assert.match(d.roof, /^flat #/);
  const inf = describeLook(lookOf(bld({ look: {} })));
  assert.match(inf.colour, /inferred$/);
  assert.match(inf.roof, /inferred$/);
});

// ------------------------------------------------------------------ roofs
const stubBatch = () => {
  const calls = { cap: [], capH: [], face: [] };
  return { calls, cap: (...a) => calls.cap.push(a), capH: (...a) => calls.capH.push(a), face: (...a) => calls.face.push(a) };
};
const lookFor = (shape, h, extra = {}) => ({ roof: { shape, h, dir: null, orientation: '', colour: [0.5, 0.5, 0.5], material: null, ...extra }, s: [STYLE.ribbon, 12, 3.6, 0] });

test('obb: the box runs along the longest edge', () => {
  const o = obb(sq(0, 0, 10, 4));
  assert.deepEqual([o.ux, o.uz, o.vx, o.vz, o.hu, o.hv, o.cx, o.cz].map((v) => v + 0), [1, 0, 0, 1, 5, 2, 5, 2]);
});

test('addRoof: flat, and any shape without a height, is one cap', () => {
  for (const [shape, h] of [['flat', 0], ['gabled', 0], ['mystery', 3]]) {
    const b = stubBatch();
    assert.equal(addRoof(b, sq(0, 0, 10, 4), 10, lookFor(shape, h), [0.8, 0.8, 0.8]), 'flat', shape);
    assert.equal(b.calls.cap.length, 1);
    assert.equal(b.calls.face.length, 0);
  }
});

test('addRoof: gabled builds two slopes and two wall-coloured ends, with no ledge on a box footprint', () => {
  const b = stubBatch();
  assert.equal(addRoof(b, sq(0, 0, 10, 4), 10, lookFor('gabled', 3), [0.8, 0.8, 0.8]), 'gabled');
  assert.equal(b.calls.face.length, 4);
  assert.equal(b.calls.cap.length, 0);
  const top = Math.max(...b.calls.face.flatMap((f) => f[0].map((p) => p[1])));
  assert.equal(top, 13, 'the ridge is roof:height above the eaves');
  assert.equal(b.calls.face.filter((f) => f[1][0] === 0.8).length, 2, 'the two gable ends take the wall colour');
});

test('addRoof: hipped shortens the ridge, pyramidal meets at the centre, dome rings up', () => {
  const hip = stubBatch();
  assert.equal(addRoof(hip, sq(0, 0, 10, 4), 10, lookFor('hipped', 3), [0.8, 0.8, 0.8]), 'hipped');
  assert.equal(hip.calls.face.length, 4);
  assert.equal(hip.calls.face.filter((f) => f[1][0] === 0.8).length, 0, 'hip ends are roof-coloured');

  const pyr = stubBatch();
  assert.equal(addRoof(pyr, sq(0, 0, 10, 4), 10, lookFor('pyramidal', 3), [0.8, 0.8, 0.8]), 'pyramidal');
  assert.equal(pyr.calls.face.length, 4);
  for (const f of pyr.calls.face) assert.deepEqual(f[0][2], [5, 13, 2], 'every slope meets at the apex');

  const dome = stubBatch();
  assert.equal(addRoof(dome, sq(0, 0, 10, 4), 10, lookFor('dome', 3), [0.8, 0.8, 0.8]), 'dome');
  assert.ok(dome.calls.face.length >= 8);
  const apex = Math.max(...dome.calls.face.flatMap((f) => f[0].map((p) => p[1])));
  assert.ok(Math.abs(apex - 13) < 1e-9);
});

test('addRoof: skillion slopes one way and its side walls take the wall colour', () => {
  const b = stubBatch();
  assert.equal(addRoof(b, sq(0, 0, 10, 4), 10, lookFor('skillion', 3, { dir: 90 }), [0.8, 0.8, 0.8]), 'skillion');
  assert.equal(b.calls.capH.length, 1);
  assert.equal(b.calls.face.length, 4);
  // roof:direction 90 = east = +x: the east edge is the high one
  const ys = b.calls.capH[0][1];
  assert.ok(Math.abs(Math.max(...ys) - 13) < 1e-9 && Math.abs(Math.min(...ys) - 10) < 1e-9);
  const east = b.calls.capH[0][0].map((p, i) => [p, ys[i]]).filter(([p]) => p[0] === 10).map(([, y]) => y);
  assert.deepEqual(east, [13, 13]);
});

test('addRoof: a footprint that is not its box keeps a flat ledge under the slopes', () => {
  const b = stubBatch();
  addRoof(b, [[0, 0], [10, 0], [10, 4], [5, 4], [5, 2], [0, 2]], 10, lookFor('gabled', 3), [0.8, 0.8, 0.8]);
  assert.equal(b.calls.cap.length, 1, 'the ledge');
});

// ------------------------------------------------------------------ the one rule
test('the play area is inside the data frame and the bounds are the ones the config declares', () => {
  const b = HK_BOUNDS, e = extent(hkData().buildings.flatMap((q) => q.pts));
  assert.ok(b.minX < b.maxX && b.minZ < b.maxZ);
  assert.ok(e.x0 < b.minX && e.x1 > b.maxX && e.z0 < b.minZ && e.z1 > b.maxZ, 'buildings reach past the play area on every side');
});

test('Central pavement shares a bounded light volume and preserves the source material', async () => {
  const { MeshStandardMaterial } = await import('three');
  const { litPavement } = await import('../src/hk_light.js');
  const { HK_FURNITURE } = await import('../src/hk_config.js');
  const source = new MeshStandardMaterial(), pavement = litPavement(source);
  assert.notEqual(pavement, source);
  assert.equal(litPavement(source), pavement);
  const texture = pavement.userData.hkLight;
  assert.equal(litPavement(new MeshStandardMaterial()).userData.hkLight, texture);
  assert.equal(source.userData.hkLight, undefined);
  const { data, width, height, depth } = texture.image;
  const sample = (x, z) => {
    const i = Math.floor((x - HK_BOUNDS.minX) * width / (HK_BOUNDS.maxX - HK_BOUNDS.minX));
    const k = Math.floor((z - HK_BOUNDS.minZ) * depth / (HK_BOUNDS.maxZ - HK_BOUNDS.minZ));
    return data[(k * height) * width + i];
  };
  const [x, z, dx, dz] = HK_FURNITURE.lamps[0];
  assert.ok(sample(x + dx, z + dz) > sample(x + 14, z));
  assert.ok(sample(-55, -20) > 0);
  assert.equal(data.length, width * height * depth);
});

test('Central railing pickets share one buffer with the same spacing on either axis', async () => {
  await import('./helpers/map_harness.mjs');
  const { guardrail } = await import('../src/hk_props.js');
  for (const axis of ['x', 'z']) {
    const pieces = [];
    const builder = { box() {}, collider() {}, add: (_, g) => pieces.push(g) };
    guardrail(builder, {}, axis, 8, 0, 2.6);
    assert.equal(pieces.length, 1);
    const mesh = pieces[0];
    mesh.computeBoundingBox();
    assert.equal(mesh.index.count, 19 * 36);
    const { min, max } = mesh.boundingBox;
    const across = axis === 'x' ? 'z' : 'x';
    assert.ok(Math.abs(min[axis] - 0.121) < 1e-5);
    assert.ok(Math.abs(max[axis] - 2.479) < 1e-5);
    assert.ok(Math.abs(max[across] - 8.009) < 1e-5);
    mesh.dispose();
  }
});
