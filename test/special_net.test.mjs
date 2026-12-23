// Specials codecs (src/special_net.js): round trip, quantisation, hostile records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRONE, GRAPPLE_KINDS, GRAPPLE_PHASES, SHRINK, SPECIALS_NET as N } from '../src/config_specials.js';
import { createGrapple } from '../src/special_grapple.js';
import { createDrone } from '../src/special_drone.js';
import { createShrink, shrinkStep } from '../src/special_shrink.js';
import {
  decodeDrone, decodeGrapple, decodeShrink, encodeDrone, encodeGrapple, encodeShrink,
} from '../src/special_net.js';

const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);

function walkFinite(value, path = 'root') {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is not finite`);
    assert.equal(Object.is(value, -0), false, `${path} is -0`);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const k of Object.keys(value)) walkFinite(value[k], `${path}.${k}`);
}

function freezeDeep(o) {
  if (!o || typeof o !== 'object' || Object.isFrozen(o)) return o;
  for (const k of Object.keys(o)) freezeDeep(o[k]);
  return Object.freeze(o);
}

test('grapple, drone and shrink round-trip inside a quantisation step', () => {
  const g0 = decodeGrapple(encodeGrapple(createGrapple()));
  assert.equal(g0.phase, 'idle');
  assert.equal(g0.kind, '');
  assert.equal(g0.anchor, null);
  assert.equal(g0.targetId, 0);
  walkFinite(g0);

  const grappled = {
    phase: 'reeling', kind: 'world', anchor: { x: 1.234, y: -2, z: 3.456 },
    targetId: 0, length: 12.34, cooldown: 0.53, fallGuard: 0.6,
  };
  const g = decodeGrapple(encodeGrapple(grappled));
  assert.equal(g.phase, 'reeling');
  assert.equal(g.kind, 'world');
  close(g.anchor.x, grappled.anchor.x, N.posStep / 2);
  close(g.anchor.y, grappled.anchor.y, N.posStep / 2);
  close(g.anchor.z, grappled.anchor.z, N.posStep / 2);
  close(g.length, grappled.length, N.lengthStep / 2);
  close(g.cooldown, grappled.cooldown, N.timeStep / 2);
  close(g.fallGuard, grappled.fallGuard, N.timeStep / 2);
  walkFinite(g);

  const enemy = {
    phase: 'attached', kind: 'enemy', anchor: { x: 4, y: 1, z: -6.02 },
    targetId: 12, length: 8, cooldown: 0, fallGuard: 0,
  };
  const ge = decodeGrapple(encodeGrapple(enemy));
  assert.equal(ge.kind, 'enemy');
  assert.equal(ge.targetId, 12);
  assert.equal(ge.phase, 'attached');

  const d0 = decodeDrone(encodeDrone(createDrone()));
  assert.equal(d0.phase, 'idle');
  close(d0.battery, DRONE.batteryMax, (N.levelStep / 2) * DRONE.batteryMax + 1e-6);
  assert.equal(d0.marks.length, 0);
  assert.equal(d0.hp, DRONE.hp);
  walkFinite(d0);

  const flying = {
    phase: 'flying', pos: { x: 10.337, y: 4.2, z: -20.01 }, vel: { x: 1.234, y: -0.4, z: 3 },
    yaw: -1.5707, pitch: 0.333, hp: 17.4, battery: 12.34, signal: 0.42, cooldown: 0,
    marks: [
      { id: 4, life: 3.2, x: 1, y: 2, z: 3 },
      { id: 9, life: 7.76, x: -2.5, y: 0, z: 8 },
    ],
  };
  const d = decodeDrone(encodeDrone(flying));
  assert.equal(d.phase, 'flying');
  close(d.pos.x, flying.pos.x, N.posStep / 2);
  close(d.vel.x, flying.vel.x, N.velStep / 2);
  close(d.yaw, flying.yaw, N.yawStep / 2);
  close(d.pitch, flying.pitch, N.pitchStep / 2);
  assert.equal(d.hp, 17);
  close(d.battery, flying.battery, (N.levelStep / 2) * DRONE.batteryMax + 1e-6);
  close(d.signal, flying.signal, N.levelStep / 2);
  assert.equal(d.marks.length, 2);
  close(d.marks[0].life, flying.marks[0].life, N.markStep / 2);
  close(d.marks[1].life, 7.76, N.markStep / 2);
  walkFinite(d);

  const fresh = decodeShrink(encodeShrink(createShrink()));
  assert.equal(fresh.phase, 'normal');
  assert.equal(fresh.scale, 1);
  assert.equal(fresh.meter, 0);
  const shrunk = shrinkStep(createShrink(), { beam: true }, 0.37);
  const back = decodeShrink(encodeShrink(shrunk));
  assert.equal(back.phase, shrunk.phase);
  close(back.scale, shrunk.scale, N.scaleStep / 2);
  close(back.meter, shrunk.meter, 1 / N.meterSteps / 2 + 1e-9);
  close(back.timeLeft, shrunk.timeLeft, N.timeStep / 2);
  walkFinite(back);
  // full size and a value a half-step under 1 both survive
  const almost = decodeShrink(encodeShrink({ phase: 'growing', scale: 0.999, meter: 0.5, timeLeft: 0, immuneLeft: 1.04 }));
  assert.ok(almost);
  assert.ok(almost.scale <= 1 && almost.scale >= 0.99);
});

test('encode rejects a state this program built wrong and does not mutate a frozen one', () => {
  assert.throws(() => encodeGrapple(null), TypeError);
  assert.throws(() => encodeGrapple({ phase: 'attached', kind: 'world', anchor: null }), TypeError);
  assert.throws(() => encodeGrapple({ phase: 'nope', kind: '' }), TypeError);
  assert.throws(() => encodeDrone({ phase: 'flying', pos: { x: NaN, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } }), TypeError);
  assert.throws(() => encodeShrink({ phase: 'small', scale: NaN, meter: 0, timeLeft: 1, immuneLeft: 0 }), TypeError);
  assert.throws(() => encodeShrink({ phase: 'tiny', scale: 1, meter: 0 }), TypeError);
  const g = freezeDeep(createGrapple());
  const d = freezeDeep(createDrone());
  const s = freezeDeep(createShrink());
  const gb = JSON.stringify(g);
  const db = JSON.stringify(d);
  const sb = JSON.stringify(s);
  walkFinite(decodeGrapple(encodeGrapple(g)));
  walkFinite(decodeDrone(encodeDrone(d)));
  walkFinite(decodeShrink(encodeShrink(s)));
  assert.equal(JSON.stringify(g), gb);
  assert.equal(JSON.stringify(d), db);
  assert.equal(JSON.stringify(s), sb);
});

test('hostile records are null and never throw, and they do not pollute Object', () => {
  const junk = [null, undefined, 0, 'g', [], true, () => {}, { t: 'nope' }, { t: 'g' }, { t: 'd' }, { t: 's' }];
  for (const msg of junk) {
    assert.equal(decodeGrapple(msg), null);
    assert.equal(decodeDrone(msg), null);
    assert.equal(decodeShrink(msg), null);
  }
  const badG = [
    { t: 'g', p: 99, k: 0, a: null, i: 0, n: 0, c: 0, f: 0 },
    { t: 'g', p: 1.5, k: 0, a: null, i: 0, n: 0, c: 0, f: 0 },
    { t: 'g', p: 0, k: 0, a: [NaN, 0, 0], i: 0, n: 0, c: 0, f: 0 },
    { t: 'g', p: 0, k: 0, a: [Infinity, 0, 0], i: 0, n: 0, c: 0, f: 0 },
    { t: 'g', p: 0, k: 0, a: [1e9, 0, 0], i: 0, n: 0, c: 0, f: 0 },
    { t: 'g', p: 0, k: 0, a: null, i: 0, n: -1, c: 0, f: 0 },
    { t: 'g', p: GRAPPLE_PHASES.indexOf('attached'), k: GRAPPLE_KINDS.indexOf('world'), a: null, i: 0, n: 1, c: 0, f: 0 },
    { t: 'g', p: GRAPPLE_PHASES.indexOf('attached'), k: GRAPPLE_KINDS.indexOf('enemy'), a: [0, 1, 0], i: 0, n: 1, c: 0, f: 0 },
    { t: 'g', p: GRAPPLE_PHASES.indexOf('attached'), k: GRAPPLE_KINDS.indexOf('world'), a: [0, 1, 0], i: 4, n: 1, c: 0, f: 0 },
    { t: 'g', p: 0, k: 0, a: [0, 0, 0], i: -1, n: 0, c: 0, f: 0 },
  ];
  for (const msg of badG) assert.equal(decodeGrapple(msg), null);
  const marks = [];
  for (let i = 1; i <= N.maxMarks + 1; i++) marks.push([i, 1, 0, 0, 0]);
  assert.equal(decodeDrone({
    t: 'd', p: 2, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 10, b: 1, s: 1, c: 0, m: marks,
  }), null);
  assert.equal(decodeDrone({
    t: 'd', p: 2, x: 0, y: 1, z: 0, vx: 0, vy: NaN, vz: 0, yaw: 0, pitch: 0, hp: 10, b: 1, s: 1, c: 0, m: [],
  }), null);
  assert.equal(decodeDrone({
    t: 'd', p: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 1.5, b: 1, s: 1, c: 0, m: [],
  }), null);
  assert.equal(decodeShrink({ t: 's', p: 0, sc: 0.2, tm: 0, m: 0, i: 0 }), null);
  assert.equal(decodeShrink({ t: 's', p: 0, sc: 1.2, tm: 0, m: 0, i: 0 }), null);
  assert.equal(decodeShrink({ t: 's', p: 0, sc: NaN, tm: 0, m: 0, i: 0 }), null);
  assert.equal(decodeShrink({ t: 's', p: 0, sc: 1, tm: 0, m: 17, i: 0 }), null);
  const ok = decodeShrink({ t: 's', p: 0, sc: 1, tm: 0, m: 0, i: 0, polluted: true, extra: { a: 1 } });
  assert.ok(ok);
  assert.equal(ok.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  const neg = decodeGrapple({ t: 'g', p: 0, k: 0, a: [-0, 0, 0], i: 0, n: 0, c: 0, f: 0 });
  assert.ok(neg);
  assert.equal(Object.is(neg.anchor.x, -0), false);
  assert.equal(neg.anchor.x, 0);
  // a record may carry keys this codec does not read; they are not copied onto the result
  const drone = decodeDrone({
    t: 'd', p: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 3, b: 0, s: 0, c: 0, m: [],
    constructor: { polluted: true },
  });
  assert.ok(drone);
  assert.equal(drone.constructor, Object);
  assert.equal({}.polluted, undefined);
});

test('a live shrink state and a world rope agree on the phase tables', () => {
  assert.equal(GRAPPLE_PHASES[encodeGrapple(createGrapple()).p], 'idle');
  const small = shrinkStep(shrinkStep(createShrink(), { beam: true }, SHRINK.exposeTime), {}, 0.05);
  const msg = encodeShrink(small);
  assert.equal(msg.t, 's');
  assert.ok(msg.m >= 0 && msg.m <= N.meterSteps);
  assert.ok(msg.sc >= SHRINK.minScale && msg.sc <= 1);
  const back = decodeShrink(msg);
  assert.equal(back.phase, 'small');
  close(back.scale, SHRINK.scale, N.scaleStep / 2);
});
