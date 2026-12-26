// The pilot's aids (src/pilot_view.js): a marker for the pilot's own body, brackets on soldiers the
// camera really sees, the corner map centred on the drone.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { screenMarker, shownHeight, spotBox, spotCandidate, pilotAids, markShown } from '../src/pilot_view.js';
import { PILOT_VIEW } from '../src/config_drone_sortie.js';
import { createTracker, buildMarkers, pilotView } from '../src/hud_minimap.js';
import { createDrawState, MARKER } from '../src/hud_minimap_draw.js';
import { DRONE_SORTIE_TEXT } from '../src/text_drone_sortie.js';

const W = 1180, H = 820, PX = 100, PY = 160;

test('the body marker sits on the body when the camera has it in view', () => {
  const m = screenMarker({ x: 0.2, y: -0.3 }, { x: 1, y: -2, z: -10 }, W, H, PX, PY);
  assert.deepEqual([Math.round(m.x), Math.round(m.y), m.edge], [W / 2 + 118, H / 2 + 123, false]);
});

test('out of view it goes to the screen edge in its direction, inside the pads, with an arrow angle', () => {
  const right = screenMarker({ x: 1.6, y: 0 }, { x: 9, y: 0, z: -5 }, W, H, PX, PY);
  assert.deepEqual([Math.round(right.x), Math.round(right.y), right.edge], [W - PX, H / 2, true]);
  assert.ok(Math.abs(right.angle - Math.PI / 2) < 1e-6, 'the arrow points right');
  const behindLeft = screenMarker({ x: 0.4, y: 0.1 }, { x: -3, y: 0, z: 8 }, W, H, PX, PY);
  assert.equal(Math.round(behindLeft.x), PX, 'behind the camera: its own side, not the mirrored projection');
  const below = screenMarker({ x: 0, y: 0 }, { x: 0, y: 0, z: 5 }, W, H, PX, PY);
  assert.deepEqual([Math.round(below.x), Math.round(below.y), below.edge], [W / 2, H - PY, true], 'straight behind: at the bottom');
  for (const [nx, ny, cz] of [[3, 2, -1], [-5, 0.2, -1], [0.1, -9, -1], [0.3, 0.3, 4], [-0.9, 0.99, -3]]) {
    const m = screenMarker({ x: nx, y: ny }, { x: nx, y: ny, z: cz }, W, H, PX, PY);
    assert.ok(m.x >= PX - 0.5 && m.x <= W - PX + 0.5 && m.y >= PY - 0.5 && m.y <= H - PY + 0.5, `(${nx}, ${ny}, ${cz}) stays inside the pads: ${m.x}, ${m.y}`);
  }
});

test('a soldier at 25 m is about 15 px on a small screen; its bracket is never smaller than the least size', () => {
  const px = shownHeight(1.8, 25, 80, 430);
  assert.ok(px > 12 && px < 24, px.toFixed(1) + ' px');
  assert.equal(spotBox(1.8, 60, 80, 430).h, PILOT_VIEW.spotMin);
  const near = spotBox(1.8, 8, 80, 820);
  assert.ok(near.h > 100 && near.w < near.h, 'close up the bracket follows the body');
});

test('a bracket only for a living, known enemy in view and in range, and only with screen helpers on', () => {
  const ok = { helpers: true, alive: true, hostile: true, known: true, dist: 25, range: Infinity, ndc: { x: 0.2, y: -0.1, z: 0.9 } };
  assert.equal(spotCandidate(ok), true);
  for (const o of [{ helpers: false }, { alive: false }, { hostile: false }, { known: false }, { dist: PILOT_VIEW.spotRange + 1 }, { dist: 30, range: 20 },
    { dist: 2 }, { ndc: { x: 1.2, y: 0, z: 0.9 } }, { ndc: { x: 0, y: -1.1, z: 0.9 } }, { ndc: { x: 0, y: 0, z: 1.02 } }]) {
    assert.equal(spotCandidate({ ...ok, ...o }), false, JSON.stringify(o));
  }
  assert.equal(spotCandidate(ok, { ...PILOT_VIEW, spot: false }), false, 'one constant switches it off');
});

// a real camera over a fake world: one enemy in the open, one behind a wall, one behind the camera, a team-mate
function world({ wall = true } = {}) {
  const cam = new THREE.PerspectiveCamera(80, W / H, 0.1, 500);
  cam.position.set(0, 10, 0); cam.lookAt(0, 1, -30); cam.updateMatrixWorld(true);
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  const ent = (x, z, o = {}) => ({ alive: true, body: { x, y: 0, z, h: 1.8 }, ...o });
  const list = [
    { id: 1, ent: ent(0, 12) }, // me: behind the camera
    { id: 2, ent: ent(0, -30) }, { id: 3, ent: ent(6, -34) }, { id: 4, ent: ent(0, 40) }, { id: 5, ent: ent(-4, -28) },
  ];
  const losCalls = [];
  const g = {
    myId: 1, time: 5, player: list[0].ent, renderer: { domElement: { clientWidth: W, clientHeight: H } }, weather: {},
    roster: { list, hostile: (a, b) => b !== 5 }, // 5 is a team-mate
    physics: { los: (ax, ay, az, bx, by, bz) => { losCalls.push(bx); return !(wall && bx === 6); } },
  };
  const sp = { g, _v: new THREE.Vector3() };
  return { sp, cam, g, losCalls, mine: { drone: { phase: 'flying' } } };
}

test('in the picture: the enemy in the open gets a bracket, the one behind the wall and the one behind the camera do not', () => {
  const { sp, cam, mine, g } = world();
  const info = {};
  pilotAids(sp, mine, cam, info);
  assert.equal(info.spots.length, 1);
  assert.ok(Math.abs(info.spots[0].x - W / 2) < 2, 'on the soldier the camera looks at');
  assert.ok(info.spots[0].h >= PILOT_VIEW.spotMin);
  assert.ok(info.body && info.body.edge, 'the body is behind the camera: its marker is on the edge');
  assert.ok(Math.abs(info.body.dist - Math.hypot(12, 10 - 0.9)) < 0.01);
  // the wall goes: the second one shows at the next look, not before
  const open = world({ wall: false });
  const info2 = {};
  pilotAids(open.sp, open.mine, open.cam, info2);
  assert.equal(info2.spots.length, 2, 'never the team-mate, never the one behind');
  g.time = 5.01; sp.g.physics.los = () => true;
  pilotAids(sp, mine, cam, info);
  assert.equal(info.spots.length, 1, 'inside spotEvery the last answer stands');
  g.time = 5 + PILOT_VIEW.spotEvery + 0.01;
  pilotAids(sp, mine, cam, info);
  assert.equal(info.spots.length, 2);
});

test('no brackets under Realistic (the body marker stays: it is the pilot\u2019s own), nothing at all on foot', async () => {
  const { setMatchRules } = await import('../src/rules.js');
  const r = world(), info = {};
  setMatchRules(r.g, { rp: 'realistic' });
  pilotAids(r.sp, r.mine, r.cam, info);
  assert.equal(info.spots.length, 0);
  assert.ok(info.body, 'the body marker is still there');
  const w = world(), foot = {};
  pilotAids(w.sp, { drone: { phase: 'idle' } }, w.cam, foot);
  assert.deepEqual([foot.body, foot.spots.length], [null, 0]);
});

test('the MARK label of a marked enemy: only in line of sight of the viewer, never under Realistic', async () => {
  const { setMatchRules } = await import('../src/rules.js');
  const { sp, cam, g } = world();
  const open = g.roster.list[1].ent.body, hidden = g.roster.list[2].ent.body; // id 2 in the open, id 3 behind the wall
  assert.equal(markShown(sp, 2, cam, open), true);
  assert.equal(markShown(sp, 3, cam, hidden), false, 'marked, then behind cover: the label goes');
  g.physics.los = () => true; g.time += PILOT_VIEW.spotEvery + 0.01;
  assert.equal(markShown(sp, 3, cam, hidden), true, 'and comes back when he is in sight again');
  assert.equal(markShown(sp, 3, cam, hidden, { ...PILOT_VIEW, markSight: false }), true, 'one constant restores the old label');
  setMatchRules(g, { rp: 'realistic' });
  assert.equal(markShown(sp, 2, cam, open), false, 'Realistic has no such label');
  assert.equal(markShown(sp, 2, cam, open, { ...PILOT_VIEW, markSight: false }), true);
});

test('the corner map in flight: centred on the drone, heading from its camera, the body marked', () => {
  const drone = { phase: 'flying', pos: { x: 30, y: 12, z: -40 }, cam: { yaw: 1.2 } };
  const g = { mode: 'duel', myId: 1, time: 3, player: { yaw: 0.3, body: { x: 2, y: 0, z: 5 } },
    specials: { feedActive: () => true, slots: new Map([[1, { drone }]]) },
    roster: { list: [], local: { id: 1, team: -1 }, localId: 1, me: 1 }, physics: null };
  assert.equal(pilotView(g), drone);
  const ds = buildMarkers(createTracker(), g, createDrawState(), 3);
  assert.deepEqual([ds.px, ds.pz, ds.yaw], [30, -40, 1.2]);
  assert.equal(ds.markerCount, 1);
  assert.deepEqual([ds.markers[0].kind, ds.markers[0].x, ds.markers[0].z], [MARKER.body, 2, 5]);
  g.specials.feedActive = () => false;
  const foot = buildMarkers(createTracker(), g, createDrawState(), 3);
  assert.deepEqual([foot.px, foot.pz, foot.markerCount], [2, 5, 0], 'on foot the map is centred on the player as before');
});

test('the marker has its words in both languages', () => {
  assert.match(DRONE_SORTIE_TEXT.en.pilotBody, /YOUR BODY \{n\} m/);
  assert.match(DRONE_SORTIE_TEXT.zh.pilotBody, /本体 \{n\} 米/);
});
