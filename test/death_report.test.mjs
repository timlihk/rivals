// The death explanation (src/death_report.js, src/death_area.js, src/death_text.js): direction of the fatal
// hit relative to the victim's facing, distance rounding, kinds (shot, blast, melee, fall, own blast), the
// named-street lookup and the words the card shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bearingDeg, sectorOf, roundDist, deathKind, deathReport } from '../src/death_report.js';
import { segDist, nearestName, englishName, areaLookup, setAreasForTest } from '../src/death_area.js';
import { deathCardModel } from '../src/death_text.js';

// yaw 0 faces -z (src/player.js: forward = (-sin yaw, -cos yaw)); right is +x
const V = { x: 0, z: 0, yaw: 0, id: 1 };

test('bearing: ahead 0, right +90, left -90, behind 180', () => {
  assert.equal(Math.round(bearingDeg(0, 0, 0, 0, -10)), 0);
  assert.equal(Math.round(bearingDeg(0, 0, 0, 10, 0)), 90);
  assert.equal(Math.round(bearingDeg(0, 0, 0, -10, 0)), -90);
  assert.equal(Math.round(bearingDeg(0, 0, 0, 0, 10)), 180);
  assert.equal(bearingDeg(0, 0, 0, 0, 0), null);
});

test('bearing follows the facing: turned to face +x, a shooter at +x is ahead', () => {
  const yaw = -Math.PI / 2; // forward (-sin, -cos) = (1, 0)
  assert.equal(Math.round(bearingDeg(0, 0, yaw, 10, 0)), 0);
  assert.equal(Math.round(bearingDeg(0, 0, yaw, 0, 10)), 90); // right of +x facing is +z
  assert.equal(Math.round(Math.abs(bearingDeg(0, 0, yaw, -10, 0))), 180);
});

test('sectors: eight of 45 degrees, boundaries go clockwise', () => {
  assert.equal(sectorOf(0), 'front');
  assert.equal(sectorOf(22.4), 'front');
  assert.equal(sectorOf(22.5), 'frontRight');
  assert.equal(sectorOf(-22.5), 'front');
  assert.equal(sectorOf(-23), 'frontLeft');
  assert.equal(sectorOf(90), 'right');
  assert.equal(sectorOf(135), 'behindRight');
  assert.equal(sectorOf(180), 'behind');
  assert.equal(sectorOf(-180), 'behind');
  assert.equal(sectorOf(-135), 'behindLeft');
  assert.equal(sectorOf(-90), 'left');
  assert.equal(sectorOf(NaN), null);
});

test('distance rounds to whole metres and never reads 0', () => {
  assert.equal(roundDist(12.49), 12);
  assert.equal(roundDist(12.5), 13);
  assert.equal(roundDist(0.2), 1);
  assert.equal(roundDist(-1), null);
  assert.equal(roundDist(undefined), null);
});

test('kinds', () => {
  assert.equal(deathKind({ weapon: 'fall' }, 1), 'fall');
  assert.equal(deathKind({ weapon: 'grenade', by: 1 }, 1), 'self');
  assert.equal(deathKind({ weapon: 'grenade', self: true }, 1), 'self');
  assert.equal(deathKind({ weapon: 'grenade', by: 2 }, 1), 'blast');
  assert.equal(deathKind({ weapon: 'knife', by: 2 }, 1), 'melee');
  assert.equal(deathKind({ weapon: 'ar', by: 2 }, 1), 'shot');
  assert.equal(deathKind(null, 1), 'shot');
});

test('a rifle kill from behind-left at 23.6 m, with the shooter near a named street', () => {
  const r = deathReport({
    victim: V, from: { x: -16.7, z: 16.7 }, shooter: { x: -16.7, z: 16.7 },
    info: { weapon: 'ar', by: 2, head: false }, areaAt: (x, z) => (x < 0 ? 'Ice House Street' : null),
  });
  assert.equal(r.kind, 'shot');
  assert.equal(r.sector, 'behindLeft');
  assert.equal(r.angle, -135);
  assert.equal(r.dist, 24);
  assert.equal(r.head, false);
  assert.equal(r.area, 'Ice House Street');
});

test('a headshot from the front uses the hit source, falls back to the avatar', () => {
  const r = deathReport({ victim: V, from: null, shooter: { x: 1, z: -40 }, info: { weapon: 'sniper', by: 2, head: true } });
  assert.equal(r.sector, 'front');
  assert.equal(r.dist, 40);
  assert.equal(r.head, true);
  assert.equal(r.area, null);
});

test('a grenade: direction and distance to the burst, area from the thrower, never a headshot', () => {
  const r = deathReport({
    victim: V, from: { x: 3, z: 0 }, shooter: { x: 30, z: 0 },
    info: { weapon: 'grenade', by: 2, head: true }, areaAt: (x) => (x > 20 ? 'Chater Road' : null),
  });
  assert.equal(r.kind, 'blast');
  assert.equal(r.sector, 'right');
  assert.equal(r.dist, 3);
  assert.equal(r.head, false);
  assert.equal(r.area, 'Chater Road');
});

test('fall and own grenade: no direction', () => {
  const f = deathReport({ victim: V, from: { x: 0, z: 0 }, info: { weapon: 'fall' } });
  assert.deepEqual([f.kind, f.sector, f.dist], ['fall', null, null]);
  const s = deathReport({ victim: V, from: { x: 2, z: 0 }, info: { weapon: 'grenade', by: 1 } });
  assert.deepEqual([s.kind, s.sector, s.dist], ['self', null, null]);
});

test('missing facing or positions leave the direction out without throwing', () => {
  const r = deathReport({ victim: { x: 0, z: 0 }, from: { x: 5, z: 0 }, info: { weapon: 'ar', by: 2 } });
  assert.equal(r.sector, null);
  assert.equal(r.dist, 5);
  const e = deathReport({});
  assert.equal(e.kind, 'shot');
  assert.equal(e.sector, null);
});

test('area lookup: nearest named line within the limit, English part of the name', () => {
  assert.equal(Math.round(segDist(0, 5, -10, 0, 10, 0)), 5);
  assert.equal(segDist(20, 0, -10, 0, 10, 0), 10);
  const lines = [{ name: 'A Road', pts: [[-10, 0], [10, 0]] }, { name: 'B Street', pts: [[0, 8], [0, 30]] }];
  assert.equal(nearestName(lines, 0, 3), 'A Road');
  assert.equal(nearestName(lines, 1, 20), 'B Street');
  assert.equal(nearestName(lines, 200, 200), null);
  assert.equal(englishName('德輔道中 Des Voeux Road Central'), 'Des Voeux Road Central');
  assert.equal(englishName('南圍路'), '南圍路');
});

test('every map names a nearby descriptive place; Central names its streets', () => {
  const expected = {
    pier: [[0, 1, 'the central gantry']],
    bridge: [[0, 3, 'the pedestrian overpass']],
    port: [[0, 0, 'the central cargo shed']],
    town: [[0, 4, 'the town square']],
    hkcentral: [[-67, -40, 'Ice House Street']],
    namwai: [[4.6, 15, 'the central rooftop stairs']],
    oceanpark: [[31, -47, 'the lagoon bridge']],
    school: [[0, 10, 'the lower court']],
    peak: [[55, -10, 'the tram shed']],
  };
  for (const [map, points] of Object.entries(expected)) {
    const at = areaLookup(map);
    assert.equal(typeof at, 'function', map);
    for (const [x, z, name] of points) assert.equal(at(x, z), name, `${map} at ${x},${z}`);
    assert.equal(at(1000, 1000), null, `${map} far away`);
  }
  const at = areaLookup('hkcentral');
  assert.equal(at(-67, -40), 'Ice House Street'); // Blue's end of Central
  setAreasForTest('pier', [{ name: 'Test Pier', pts: [[0, 0], [1, 0]] }]);
  assert.equal(areaLookup('pier')(0, 1), 'Test Pier');
  setAreasForTest('pier', null);
});

test('card words: shot, headshot, blast, melee, fall, own grenade', () => {
  const shot = deathCardModel({ kind: 'shot', sector: 'behindLeft', angle: -135, dist: 24, head: false, area: 'Ice House Street' });
  assert.equal(shot.dir, 'From behind, left');
  assert.equal(shot.arrow, -135);
  assert.deepEqual(shot.lines, ['24 m away', 'Shooter near Ice House Street']);
  const head = deathCardModel({ kind: 'shot', sector: 'front', angle: 3, dist: 40, head: true, area: null });
  assert.deepEqual(head.lines, ['40 m away · Headshot']);
  const blast = deathCardModel({ kind: 'blast', sector: 'right', angle: 90, dist: 3, area: 'Chater Road' });
  assert.deepEqual(blast.lines, ['Blast 3 m away', 'Thrown from near Chater Road']);
  assert.deepEqual(deathCardModel({ kind: 'melee', sector: 'behind', angle: 180, dist: 1 }).lines, ['Up close']);
  assert.deepEqual(deathCardModel({ kind: 'fall' }), { arrow: null, dir: '', lines: ['You fell too far'] });
  assert.deepEqual(deathCardModel({ kind: 'self', weapon: 'grenade' }).lines, ['Your own grenade']);
  assert.equal(deathCardModel({ kind: 'shot', sector: null, dist: null }), null);
  assert.equal(deathCardModel(null), null);
});

test('duel card placement on touch: centred when clear, moved aside or down past buttons', async () => {
  const { fitCard } = await import('../src/hud_death.js');
  const view = { w: 568, h: 320 };
  assert.deepEqual(fitCard(view, 200, 50, 150, []), { x: 184, y: 150 });
  const swap = { left: 350, top: 170, right: 400, bottom: 220 };
  const extra = { left: 60, top: 160, right: 110, bottom: 210 };
  const at = fitCard(view, 200, 50, 150, [swap, extra]);
  assert.ok(at);
  for (const o of [swap, extra]) assert.ok(at.x + 200 <= o.left || o.right <= at.x || at.y + 50 <= o.top || o.bottom <= at.y);
  assert.equal(fitCard(view, 600, 50, 150, []), null, 'wider than the screen');
});
