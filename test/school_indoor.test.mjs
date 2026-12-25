// The interior light of Hillside School is generated from the plan (src/school_indoor.js): every room must
// get openings that lie on its own walls, the sun patches must lie inside the room they light, and the
// generated shader text must name every room once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scRooms, scLite, scOpAt, SC_LITE_OPS, SC_INDOOR_GLSL, SC_INDOOR_FULL_GLSL, SC_ROOM_LOOK } from '../src/school_indoor.js';
import { schoolBlocks } from '../src/school_blocks.js';
import { shadeCard, SC_CARD } from '../src/school_geo.js';
import { SC_DAY_GLSL, SC_SUN_DIR, scWalls } from '../src/school_day.js';
import { scWindows } from '../src/school_windows.js';

const rooms = scRooms();
import { SC_WIN } from '../src/school_winframe.js';
const inside = (b, p, e = 0.02) => p[0] >= b[0] - e && p[0] <= b[1] + e && p[1] >= b[2] - e && p[1] <= b[3] + e && p[2] >= b[4] - e && p[2] <= b[5] + e;

test('every enterable void is a room with a look and at least one opening', () => {
  const voids = schoolBlocks().flatMap((k) => k.voids.filter((v) => v[6] && v[6] !== 'door'));
  assert.equal(rooms.length, voids.length);
  for (const r of rooms) {
    assert.ok(SC_ROOM_LOOK[r.key], r.key + ' has no look');
    assert.ok(r.aps.length >= 1, r.key + '/' + r.name + ' has no opening');
  }
});

test('openings lie on the walls of their room and patches inside it', () => {
  for (const r of rooms) for (const a of r.aps) {
    // a window's opening stands at its glass, SC_WIN.back behind the room face (src/school_winframe.js)
    assert.ok(inside(r.box, a.lo, SC_WIN.back + 0.02) && inside(r.box, a.hi, SC_WIN.back + 0.02), `${r.key}/${r.name}: opening outside the room ${a.lo} ${a.hi}`);
    assert.ok(a.A > 0 && a.col.every((c) => c > 0 && Number.isFinite(c)));
    assert.equal(a.w.reduce((s, c) => s + Math.abs(c), 0), 1);
    assert.equal(a.lo.filter((c, i) => c === a.hi[i]).length, 1, 'an opening is flat');
  }
});

test('the corridors have no windows and are lit through doors; the south classroom gets sun patches', () => {
  for (const r of rooms.filter((q) => q.name === 'corridor')) {
    assert.ok(r.aps.length >= 3);
    assert.ok(r.aps.every((a) => a.hi[1] - a.lo[1] <= 3 || a.patch), 'only door-high openings');
  }
  const south = rooms.find((q) => q.name === 'class' && q.box[5] > -10);
  assert.ok(south.aps.some((a) => a.patch && a.w[1] === -1), 'a floor patch');
  assert.ok(south.aps.some((a) => a.patch && a.w[1] === 0), 'a wall patch (the sun is 17 degrees up)');
  const north = rooms.find((q) => q.name === 'class' && q.box[5] < -20);
  assert.ok(!north.aps.some((a) => a.patch), 'the north classroom has no window');
});

test('the shader text has one branch per room and no broken number', () => {
  assert.equal(SC_INDOOR_GLSL.split('scRoomMix(').length - 1, 2, 'the room sum is written once and called once');
  assert.ok(!/NaN|undefined|Infinity/.test(SC_INDOOR_GLSL));
});

test('a shade card carries its kind in texture coordinates no floor uses', () => {
  const got = [];
  shadeCard({ add: (m, g) => got.push(g) }, {}, 0, 0, 1, 2, 8, 0.25, 2);
  const uv = got[0].attributes.uv.array, pos = got[0].attributes.position.array;
  assert.ok([...uv].every((v) => v > 150));
  assert.equal(Math.floor((uv[1] - (SC_CARD.v - SC_CARD.step / 2)) / SC_CARD.step), 2);
  assert.ok(Math.abs(pos[1] - (8 + SC_CARD.lift)) < 1e-6);
  assert.ok(Math.abs(Math.min(pos[0], pos[3], pos[6], pos[9]) + 0.25) < 1e-6);
});

test('the tablet form keeps at most three openings a room per pixel, never a sun patch, and loses no light on average', () => {
  for (const r of rooms) {
    const { keep, rest } = scLite(r), [x0, x1, y0, y1, z0, z1] = r.box;
    assert.ok(keep.length <= SC_LITE_OPS && keep.length >= Math.min(SC_LITE_OPS, r.aps.filter((a) => !a.patch).length));
    assert.ok(keep.every((a) => !a.patch), 'no sun patch per pixel');
    assert.ok([...rest.c, ...rest.f, ...rest.w, rest.up].every((v) => v >= 0 && Number.isFinite(v)));
    // the mean light on the ceiling is the same in both forms (sampled on the grid the average was taken on)
    let full = 0, lite = 0, n = 0;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const p = [x0 + (x1 - x0) * (i + 0.5) / 6, y1, z0 + (z1 - z0) * (j + 0.5) / 6], dn = [0, -1, 0];
      for (const a of r.aps) full += a.col[1] * scOpAt(p, dn, a)[0];
      for (const a of keep) lite += a.col[1] * scOpAt(p, dn, a)[0];
      lite += rest.c[1]; n++;
    }
    assert.ok(Math.abs(full - lite) / n < 1e-6, `${r.key}/${r.name}: ${full / n} against ${lite / n}`);
    if (r.aps.some((a) => a.patch)) assert.ok(rest.c[0] > 0, 'the patches lift the ceiling');
  }
});

test('the shader text sums a room once: three opening slots, one room mix; the full form adds the rest', () => {
  for (const [text, full] of [[SC_INDOOR_GLSL, false], [SC_INDOOR_FULL_GLSL, true]]) {
    const body = text.slice(text.indexOf('vec3 scIndoor('));
    assert.equal(body.split('scOp(').length - 1, SC_LITE_OPS);
    assert.equal(body.split('scRoomMix(').length - 1, 1);
    assert.equal(body.split('lo=vec3(').length - 1, rooms.length);
    assert.equal(body.includes('scMore('), full);
    assert.equal(body.includes('rw.rgb'), !full, 'the averages stand in for the rest only in the small form');
    assert.ok(!/NaN|undefined|Infinity/.test(text));
  }
  assert.ok(!SC_INDOOR_GLSL.includes('scMore'), 'the small form carries none of the full form');
  const more = SC_INDOOR_FULL_GLSL.slice(SC_INDOOR_FULL_GLSL.indexOf('void scMore('), SC_INDOOR_FULL_GLSL.indexOf('vec3 scIndoor('));
  const left = rooms.reduce((n, r) => n + r.aps.length - scLite(r).keep.length, 0);
  assert.equal(more.split('scOp(').length - 1, left, 'every opening is in one place or the other');
});

test('an opening kept per pixel is flat, and the way out through it is the axis on which its corners agree', () => {
  // the shader keeps only the sign of that way (b.w) and rebuilds it as sign * equal(lo, hi)
  for (const r of rooms) for (const a of scLite(r).keep) {
    const flat = a.lo.map((v, i) => (v === a.hi[i] ? 1 : 0)), sign = a.w[0] + a.w[1] + a.w[2];
    assert.equal(flat[0] + flat[1] + flat[2], 1, `${r.key}/${r.name}: one flat axis`);
    assert.deepEqual(flat.map((v) => v * sign + 0), a.w.map((v) => v + 0));
    assert.equal(Math.abs(sign), 1);
  }
  const body = SC_INDOOR_GLSL.slice(SC_INDOOR_GLSL.indexOf('vec3 scIndoor('));
  assert.equal(body.split('vec3(equal(').length - 1, SC_LITE_OPS);
  assert.equal(body.split('scLampIn(').length - 1, 1, 'the lamps are worked out once, before the rooms are told apart');
});

test('the shafts pick their hall once a pixel; the sun is tested against a south wall and a west wall only', () => {
  const fn = (name, end) => { const i = SC_DAY_GLSL.indexOf(name); return SC_DAY_GLSL.slice(i, SC_DAY_GLSL.indexOf(end, i)); };
  const air = fn('vec3 scAir(', 'vec3 scWinGloss('), sun = fn('float scSunAt(', 'vec3 scDay('), win = fn('float scWinAt(', 'float scSunHit(');
  assert.equal(air.split('if(p.x>').length - 1, 3, 'atrium, gym, pool: picked once, outside the loop');
  assert.ok(air.indexOf('if(p.x>') < air.indexOf('for(int i=0;'));
  assert.ok(/for\(int i=0;i<\d;i\+\+\)\{[^}]*scSunHit\(q,s,sb,w,wb,hall\)/.test(air), 'each step is one test');
  assert.ok(!air.includes('scSunAt('));
  for (const text of [air, sun]) { assert.equal(text.split('hall=true').length - 1, 1); assert.ok(!/[ ,;{]n=vec3|[ ,;{]e=vec3/.test(text), 'no north or east wall for the sun'); }
  assert.equal(fn('float scSunHit(', 'float scSunAt(').split('scApG(').length - 1, 2);
  assert.equal(win.split('scApG(').length - 1, 2, 'two walls whatever the direction');
  assert.ok(!/\nbool scHall|\nvec3 sc[swne]\b/.test(SC_DAY_GLSL), 'the walls are locals');
  assert.ok(!/NaN|undefined|Infinity/.test(SC_DAY_GLSL));
});

test('a window wall is one band with at most one gap, and band less gap is exactly its windows', () => {
  const wins = scWindows(schoolBlocks()), S = SC_SUN_DIR;
  let seen = 0, sunny = 0;
  for (const r of scWalls()) for (const [k, axis, sgn] of [['s', 'z', 1], ['n', 'z', -1], ['w', 'x', -1], ['e', 'x', 1]]) {
    const w = r[k], own = wins.filter((q) => q.room === r.name && q.axis === axis && q.n[axis === 'z' ? 1 : 0] === sgn).sort((u, v) => u.p - v.p);
    if (!w) { assert.equal(own.length, 0); continue; }
    const open = w.gap[0] < w.band[1] ? [[w.band[0], w.gap[0]], [w.gap[1], w.band[1]]] : [[w.band[0], w.band[1]]];
    assert.deepEqual(open, own.map((q) => [q.p, q.q]), `${r.name} ${k}`);
    for (const q of own) assert.deepEqual([q.at, q.y0, q.y1], [w.at, w.band[2], w.band[3]]);
    if (w.gap[0] < w.band[1]) assert.ok(w.gap[1] - w.gap[0] > 1, 'a gap wider than a soft edge');
    seen += own.length;
    // the sun can only come in through the walls the sun test reads
    if (sgn * S[axis === 'z' ? 2 : 0] > 0) { assert.ok(k === 's' || k === 'w'); sunny += own.length; }
  }
  assert.equal(seen, wins.length, 'every window is in a wall');
  assert.ok(sunny >= 10 && sunny < seen);
});
