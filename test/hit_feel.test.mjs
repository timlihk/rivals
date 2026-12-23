// Hit feedback and hurt feedback rules (src/hit_feel.js, src/hits.js, src/recoil_feel.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sameBlast, hitWeight, heartEdge, sideOf } from '../src/hit_feel.js';
import { HIT_FEEL, HEART, FEEL_NUDGE, FEEL_FLINCH, FEEL_CLASS } from '../src/config_gunfeel.js';
import { FeelState } from '../src/recoil_feel.js';
import { CombatPart } from '../src/hits.js';
import { reloadEvents } from '../src/weapon_timelines.js';

function shooter() {
  const g = new CombatPart(), calls = [];
  Object.assign(g, { time: 5, _tickSum: 0, _tickT: -9,
    hud: { num: (p, v, head) => { calls.push(['num', v, head]); return { id: calls.length }; }, numAdd: (el, v, head) => calls.push(['add', v, head]),
      hitmarker: (k) => calls.push(['marker', k]) },
    audio: { hit: (h) => calls.push(['hit', h]), kill: () => calls.push(['kill']) } });
  return { g, calls };
}

test('the pellets of one blast are one number, one marker and one sound', () => {
  const { g, calls } = shooter();
  for (let i = 0; i < 5; i++) g._hitFeedback({}, 12, 'body', 'shotgun', false, 2);
  assert.deepEqual(calls, [['num', 12, false], ['marker', 'hit'], ['hit', false], ['add', 24, false], ['add', 36, false], ['add', 48, false], ['add', 60, false]]);
});

test('a head pellet and the killing pellet still show, once each', () => {
  const { g, calls } = shooter();
  g._hitFeedback({}, 12, 'body', 'shotgun', false, 2);
  g._hitFeedback({}, 17, 'head', 'shotgun', false, 2);
  g._hitFeedback({}, 17, 'head', 'shotgun', false, 2);
  g._hitFeedback({}, 10, 'body', 'shotgun', true, 2);
  assert.deepEqual(calls.filter((c) => c[0] === 'marker'), [['marker', 'hit'], ['marker', 'head'], ['marker', 'kill']]);
  assert.equal(calls.filter((c) => c[0] === 'kill').length, 1);
  assert.deepEqual(calls.filter((c) => c[0] === 'add').at(-1), ['add', 56, true]);
});

test('another target, another blast and single-bullet guns are separate hits', () => {
  const { g, calls } = shooter();
  const nums = () => calls.filter((c) => c[0] === 'num').length;
  g._hitFeedback({}, 12, 'body', 'shotgun', false, 2);
  g._hitFeedback({}, 12, 'body', 'shotgun', false, 3);
  assert.equal(nums(), 2);
  g.time += HIT_FEEL.join * 2;
  g._hitFeedback({}, 12, 'body', 'shotgun', false, 3);
  assert.equal(nums(), 3);
  g._hitFeedback({}, 22, 'body', 'ar', false, 3); g._hitFeedback({}, 22, 'body', 'ar', false, 3);
  assert.equal(nums(), 5);
  assert.equal(sameBlast({ time: 5, weaponId: 'shotgun', target: 2 }, 4, 'shotgun', 2, 9), null, 'time went back: a new match');
});

test('hit weight stays in 0..1 and grows with damage', () => {
  assert.equal(hitWeight(1), 0); assert.equal(hitWeight(500), 1);
  assert.ok(hitWeight(60) > hitWeight(25));
  assert.ok(hitWeight(17, 9) > hitWeight(17, 1), 'a pellet stands for its blast');
});

test('the low-health edge beats with the heartbeat and rests between', () => {
  assert.equal(heartEdge(10, -9), HEART.base, 'no heartbeat heard: steady');
  assert.ok(heartEdge(10, 10) > HEART.base + HEART.beat * 0.9);
  assert.ok(heartEdge(10 + HEART.second + 0.01, 10) > heartEdge(10 + HEART.second - 0.03, 10), 'the second thump');
  assert.ok(heartEdge(10 + HEART.period * 0.98, 10) < HEART.base + 0.02);
  for (let t = 0; t < 2; t += 0.01) { const v = heartEdge(10 + t, 10); assert.ok(v >= HEART.base && v <= 1); }
});

test('sideOf follows the head and is 0 on top of it', () => {
  assert.equal(sideOf(3, 0, 0), 1); assert.equal(sideOf(-3, 0, 0), -1); assert.equal(sideOf(0, 0, 1), 0);
  assert.ok(Math.abs(sideOf(0, 3, Math.PI / 2) + 1) < 1e-9);
});

test('every reload knock is a known one, moves the gun and settles; sights keep only a share', () => {
  const names = [], ars = { ads: 0, states: { railgun: { def: {} } }, feel: { nudge: (n) => names.push(n) }, models: { revolver: {} }, game: { audio: new Proxy({}, { get: () => () => {} }), player: {} } };
  for (const [, run] of reloadEvents(ars, 'railgun')) run();
  assert.ok(names.length >= 3, 'magazine out, in, bolt');
  for (const n of names) assert.ok(FEEL_NUDGE[n], n);
  const peak = (ads) => { const f = new FeelState(); f.nudge('magIn', ads); let p = 0; for (let i = 0; i < 180; i++) { f.update(1 / 120); p = Math.max(p, Math.abs(f.hRise.x)); } assert.ok(Math.abs(f.hRise.x) < 1e-3); return p; };
  assert.ok(peak(0) > 0.03 && peak(1) < peak(0) * 0.5);
  assert.equal(new FeelState().nudge('nothing'), false);
});

test('a flinch rolls away from the side hit, never touches the shot springs and cannot be wound up', () => {
  const f = new FeelState(); f.flinch(1, 1); f.update(0.03);
  const g = new FeelState(); g.flinch(-1, 1); g.update(0.03);
  assert.ok(f.hHead.x * g.hHead.x < 0);
  assert.equal(f.camP.x, 0); assert.equal(f.camY.x, 0);
  const h = new FeelState(); let p = 0;
  for (let i = 0; i < 240; i++) { if (i % 6 === 0) h.flinch(1, 1.35); h.update(1 / 120); p = Math.max(p, Math.abs(h.hHead.x)); }
  assert.ok(p < FEEL_FLINCH.head * 1.8, `peak ${p}`);
  assert.ok(FEEL_CLASS.rifle);
});
