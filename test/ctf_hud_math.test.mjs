// Capture the Flag HUD maths (src/hud_ctf_math.js): flag badges, which markers a player may see, edge placement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeOf, markersOf, placeMarker } from '../src/hud_ctf_math.js';
import { createState, step, FLAG } from '../src/ctf_rules.js';
import { CTF } from '../src/config_ctf.js';

const bases = [[-40, 0, 0], [40, 0, 0]];
const fresh = () => createState({ bases, rules: { caps: 3, dur: 600 } });
const p = (id, team, x, alive = true) => ({ id, team, x, y: 0, z: 0, alive, can: true });

test('badges: home, taken (you), dropped with a whole-second countdown', () => {
  const st = fresh();
  assert.deepEqual(badgeOf(st, 1, 7), { state: 'home', secs: 0, you: false });
  step(st, [p(7, 0, 40)], 0.05, () => null);
  assert.deepEqual(badgeOf(st, 1, 7), { state: 'taken', secs: 0, you: true });
  assert.equal(badgeOf(st, 1, 8).you, false);
  step(st, [p(7, 0, 20, false)], 0.05, (x, y, z) => [x, y, z]);
  const b = badgeOf(st, 1, 7);
  assert.equal(b.state, 'dropped');
  assert.equal(b.secs, Math.ceil(CTF.returnTime));
});

test('markers: the enemy base and our base while both are home', () => {
  const m = markersOf({ st: fresh(), myTeam: 0, myId: 7, now: 0 });
  assert.deepEqual(m.map((x) => [x.key, x.kind]), [['foe', 'attack'], ['own', 'defend']]);
  assert.deepEqual(markersOf({ st: fresh(), myTeam: 5 }), []);
});

test('markers: the carrier is pointed home; team-mates see our carrier', () => {
  const st = fresh();
  step(st, [p(7, 0, 40)], 0.05, () => null);
  const mine = markersOf({ st, myTeam: 0, myId: 7, now: 0 });
  assert.deepEqual(mine.map((x) => x.kind), ['base']);
  const mate = markersOf({ st, myTeam: 0, myId: 8, now: 0, posOf: (id) => (id === 7 ? { x: 39, y: 0, z: 1 } : null) });
  assert.equal(mate[0].kind, 'carrier'); assert.equal(mate[0].x, 39);
});

test('markers: the enemy carrying our flag shows only during a ping, never with the ping off', () => {
  const st = fresh();
  step(st, [p(9, 1, -40)], 0.05, () => null);
  const known = [{ x: -30, y: 0, z: 0, t: 10 }, null];
  const on = markersOf({ st, myTeam: 0, myId: 7, known, now: 10 + CTF.pingShow / 2, ping: true });
  assert.ok(on.some((m) => m.kind === 'ping' && m.x === -30));
  const late = markersOf({ st, myTeam: 0, myId: 7, known, now: 10 + CTF.pingShow + 0.1, ping: true });
  assert.ok(!late.some((m) => m.key === 'own'));
  const off = markersOf({ st, myTeam: 0, myId: 7, known, now: 10, ping: false });
  assert.ok(!off.some((m) => m.key === 'own'), 'Realistic: no marker through walls');
});

test('placeMarker: on screen in pixels, off screen and behind clamped to the edge', () => {
  const view = { w: 1000, h: 500 };
  const a = placeMarker({ x: 0, y: 0 }, false, view, 40);
  assert.deepEqual([a.onScreen, a.x, a.y], [true, 500, 250]);
  const r = placeMarker({ x: 3, y: 0 }, false, view, 40);
  assert.equal(r.onScreen, false); assert.equal(r.x, 960); assert.equal(r.y, 250);
  const b = placeMarker({ x: 0.2, y: 0 }, true, view, 40);
  assert.equal(b.onScreen, false); assert.ok(b.x < 500, 'behind and to the right points left');
  const c = placeMarker({ x: 0, y: 0 }, true, view, 40);
  assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y) && c.y >= 40 && c.y <= 460);
});

test('placeMarker keeps a marker out of the HUD bands at the top and bottom', () => {
  const view = { w: 1000, h: 500 }, band = { top: 172, bottom: 140 };
  const top = placeMarker({ x: 0.1, y: 0.85 }, false, view, 40, {}, band);
  assert.equal(top.onScreen, true); assert.equal(top.y, 172);
  const low = placeMarker({ x: 0, y: -3 }, false, view, 40, {}, band);
  assert.equal(low.onScreen, false); assert.equal(low.y, 360);
  const mid = placeMarker({ x: 0, y: 0 }, false, view, 40, {}, band);
  assert.equal(mid.y, 250);
  const short = placeMarker({ x: 0, y: 0.8 }, false, { w: 600, h: 280 }, 40, {}, band);
  assert.equal(short.y, (172 + 140) / 2, 'too short for both bands: the middle of the two');
});
