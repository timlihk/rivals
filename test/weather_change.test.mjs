// Weather that changes during a match: the seeded schedule, the blend of two presets, the host's choice, the
// wire fields and their validation, wetness lag, hearing under a blended rule and the metal-roof probe.
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WX_CHANGE } from '../src/config_weather_change.js';
import { WEATHER } from '../src/config.js';
import { PRESETS } from '../src/weather_presets.js';
import {
  changeMode, withChange, cleanWc, cleanChoice, changeSchedule, changeAt, stepWet, wireChange, validChange, readChange,
} from '../src/weather_change_plan.js';
import { mixPreset, mixRules } from '../src/weather_mix.js';
import { hearMulRule } from '../src/weather_rules.js';
import { roofMetal } from '../src/weather_roof.js';

const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

test('host choice: auto takes the map default, unknown is auto, wire is 0 | 1 | 2', () => {
  assert.equal(changeMode('auto', 'pier'), WX_CHANGE.wire[WX_CHANGE.mapDefault.pier]);
  assert.equal(changeMode('auto', 'school'), 0);
  assert.equal(changeMode('auto', 'nowhere'), 0);
  assert.equal(changeMode('stormy', 'school'), 2);
  assert.equal(changeMode('off', 'pier'), 0);
  assert.equal(cleanChoice('typhoon'), 'auto');
  for (const v of [3, -1, '1', null, undefined, 1.5, NaN]) assert.equal(cleanWc(v), 0);
  assert.equal(cleanWc(1), 1); assert.equal(cleanWc(2), 2);
});

test('withChange: start clear only when it changes; looks that cannot change stay fixed', () => {
  const w = { wx: 'rain', ws: 7 };
  assert.deepEqual(withChange(w, { wxChange: 'mild', wxStartClear: true }, 'pier'), { wx: 'clear', ws: 7, wc: 1 });
  assert.deepEqual(withChange(w, { wxChange: 'off', wxStartClear: true }, 'pier'), { wx: 'rain', ws: 7, wc: 0 });
  assert.deepEqual(withChange({ wx: 'night', ws: 3 }, { wxChange: 'stormy' }, 'pier'), { wx: 'night', ws: 3, wc: 0 });
  assert.equal(w.wx, 'rain'); // the input is not changed
});

test('schedule: same seed same weather for everyone, starts at the start key, follows the allowed steps', () => {
  const a = changeSchedule(12345, 2, 'clear'), b = changeSchedule(12345, 2, 'clear');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, changeSchedule(54321, 2, 'clear'));
  assert.equal(a[0].key, 'clear'); assert.equal(a[0].t, 0);
  assert.ok(a.length > 5);
  for (let i = 1; i < a.length; i++) {
    assert.ok(WX_CHANGE.next[a[i - 1].key].includes(a[i].key), `${a[i - 1].key} -> ${a[i].key}`);
    const plan = WX_CHANGE.plan[2];
    assert.ok(a[i].trans >= plan.trans[0] && a[i].trans <= plan.trans[1]);
    if (i > 1) assert.ok(a[i].t - (a[i - 1].t + a[i - 1].trans) >= plan.hold[0] - 1e-9);
  }
  assert.ok(a.some((s) => s.key === 'storm'));
});

test('schedule: mild never storms; fixed or a look that cannot change has one entry', () => {
  for (let seed = 1; seed < 40; seed++) assert.ok(!changeSchedule(seed, 1, 'clear').some((s) => s.key === 'storm'));
  assert.equal(changeSchedule(1, 0, 'clear').length, 1);
  assert.equal(changeSchedule(1, 2, 'night').length, 1);
});

test('changeAt: settled between changes, smooth inside one (no pop), late joiner gets the same state', () => {
  const s = changeSchedule(99, 2, 'clear'), c = s[1];
  assert.deepEqual(changeAt(s, 0), { a: 'clear', b: 'clear', k: 0 });
  assert.deepEqual(changeAt(s, c.t - 0.01), { a: 'clear', b: 'clear', k: 0 });
  let prev = 0;
  for (let i = 1; i <= 100; i++) {
    const st = changeAt(s, c.t + (c.trans * i) / 100);
    if (i < 100) { assert.equal(st.a, 'clear'); assert.equal(st.b, c.key); }
    const k = i < 100 ? st.k : 1;
    assert.ok(k >= prev && k - prev < 0.025, `step ${i}: ${prev} -> ${k}`);
    prev = k;
  }
  assert.deepEqual(changeAt(s, c.t + c.trans + 1), { a: c.key, b: c.key, k: 0 });
  assert.deepEqual(changeAt(s, 1234.5), changeAt(changeSchedule(99, 2, 'clear'), 1234.5));
  assert.deepEqual(changeAt(s, -5), changeAt(s, 0));
  assert.deepEqual(changeAt(s, NaN), changeAt(s, 0));
});

test('mixPreset: the ends are the presets, the middle is between them, a missing part starts from none', () => {
  const a = PRESETS.clear, b = PRESETS.storm;
  const m0 = mixPreset(a, b, 0, 0.002), m1 = mixPreset(a, b, 1, 0.002), mh = mixPreset(a, b, 0.5, 0.002);
  assert.ok(near(m0.sun, a.sun)); assert.ok(near(m1.sun, b.sun));
  assert.ok(near(m0.fog, 0.002)); assert.ok(near(m1.fog, b.fog));
  m1.grade.forEach((v, i) => assert.ok(near(v, b.grade[i])));
  assert.equal(m0.precip.density, 0); assert.ok(near(m1.precip.density, b.precip.density));
  assert.ok(near(mh.precip.density, b.precip.density / 2));
  assert.equal(m0.veil.a1, 0); assert.equal(m1.veil.a1, 1); assert.ok(near(mh.veil.a1, 0.5));
  assert.equal(m0.lightK, 0); assert.equal(m1.lightK, 1);
  assert.equal(m0.lensK, 0); assert.equal(m1.lens, 'rain');
  assert.ok(near(mh.audio.rain, b.audio.rain / 2));
  assert.equal(mixPreset(a, PRESETS.fog, 0.5, 0.002).precip, null);
  assert.ok(near(m1.precip.length, 0.45 + b.precip.fall * 0.03)); // filled as the particles fill it
});

test('mixRules: vision blends through its reciprocal (Infinity is fine), hearing linearly', () => {
  const R = WEATHER.rules;
  assert.equal(mixRules(R.clear, R.storm, 0).vis, Infinity);
  assert.equal(mixRules(R.clear, R.storm, 1).vis, R.storm.vis);
  assert.ok(near(mixRules(R.clear, R.storm, 0.5).vis, 2 * R.storm.vis));
  assert.ok(near(mixRules(R.clear, R.storm, 0.5).hear, (1 + R.storm.hear) / 2));
  assert.ok(near(mixRules(R.clear, R.storm, 1).shot, R.storm.shot));
});

test('hearing: quiet sounds use hear, gunshots use shot (bots and the player share the rule)', () => {
  const r = { hear: 0.5, shot: 0.8 };
  assert.equal(hearMulRule(r, 7), 0.5);
  assert.equal(hearMulRule(r, 60), 0.8);
  assert.equal(hearMulRule({ hear: 1 }, 60), 1);
});

test('wetness: wets fast, dries slow, never overshoots', () => {
  const up = stepWet(0, 1, 10), down = stepWet(1, 0, 10);
  assert.ok(up > 0 && up < 1 && down < 1 && down > 0);
  assert.ok(up > 1 - down, 'wetting is faster than drying');
  assert.equal(stepWet(NaN, 0.4, 1), 0.4);
  assert.equal(stepWet(0.2, 0.4, 0), 0.4);
});

test('wire: fixed weather adds nothing; values are validated; readChange keeps only good values', () => {
  assert.deepEqual(wireChange({ wc: 0, wt: 5 }), {});
  assert.deepEqual(wireChange({ wc: 2, wt: 1700000000000 }), { wc: 2, wt: 1700000000000 });
  assert.deepEqual(wireChange({ wc: 1 }), { wc: 1 });
  assert.ok(validChange({}));
  assert.ok(validChange({ wc: 1, wt: 12 }));
  for (const bad of [{ wc: 3 }, { wc: '1' }, { wc: 1, wt: -1 }, { wt: 'x' }, { wt: Infinity }, { wc: 1, wt: 1e16 }]) assert.equal(validChange(bad), false);
  assert.deepEqual(readChange({ wc: 2, wt: 9 }), { wc: 2, wt: 9 });
  assert.deepEqual(readChange({ wc: 7 }), { wc: 0 });
});

test('roof probe: metal roof over the eye, nothing in the open', () => {
  const grid = { x0: 0, z0: 0, cell: 1, nx: 4, nz: 4, h: new Float32Array(16).fill(-1e9) };
  grid.h[1 * 4 + 1] = 3;
  const physics = {
    raycast(x, y, z, dx, dy, dz, len, hit) {
      if (y < 3 || y - len > 3) return false;
      hit.solid = { surface: 'metal' }; hit.t = y - 3; return true;
    },
  };
  assert.equal(roofMetal(grid, physics, { x: 1.5, y: 1.6, z: 1.5 }), 1);
  assert.equal(roofMetal(grid, physics, { x: 2.5, y: 1.6, z: 2.5 }), 0);
  assert.equal(roofMetal(null, physics, { x: 1.5, y: 1.6, z: 1.5 }), 0);
});

test('wire: the team start keeps a good wc and refuses a bad one; the duel start refuses a bad wt', async () => {
  const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
  const { playable } = await import('../src/net_validate_play.js');
  const roster = [{ id: 1, n: 'A', team: 0 }, { id: 2, n: 'B', team: 1 }];
  const start = (o) => ({ t: 'start', mode: 'tdm', id: 2, map: 'town', wx: 'clear', ws: 99, t0: 1e12, dur: 480000, rules: { kills: 25, mins: 8, ff: false }, roster, ...o });
  assert.equal(cleanLobbyMsg(start({ wc: 2 }), 1, 1).wc, 2);
  assert.equal(cleanLobbyMsg(start({}), 1, 1).wc, undefined);
  assert.equal(cleanLobbyMsg(start({ wc: 9 }), 1, 1), null);
  assert.equal(cleanLobbyMsg(start({ wc: 1, wt: 'soon' }), 1, 1), null);
  assert.equal(playable({ t: 'start', map: 'town', wx: 'clear', wc: 1, wt: -5 }, {}), false);
  assert.equal(playable({ t: 'start', map: 'town', wx: 'clear', wc: 1, wt: 1e12 }, {}), true);
});

test('wire: the first message filter (cleanMsg) passes wc / wt of a duel and a team start through', async () => {
  const { cleanMsg } = await import('../src/net_validate.js');
  const roster = [{ id: 1, n: 'A', team: 0 }, { id: 2, n: 'B', team: 1 }];
  const duel = cleanMsg({ t: 'start', id: 3, map: 'town', ts: 1e12, wx: 'clear', ws: 5, wc: 2, wt: 1e12 });
  assert.equal(duel.wc, 2);
  assert.equal(duel.wt, 1e12);
  const team = cleanMsg({ t: 'start', mode: 'tdm', id: 3, map: 'town', ts: 1e12, wx: 'clear', ws: 5, wc: 1, t0: 1e12, dur: 480000, rules: {}, roster });
  assert.equal(team.wc, 1);
  assert.equal(cleanMsg({ t: 'start', id: 3, map: 'town', ts: 1e12, wc: 7 }), null);
});

test('wire: the shared start time is used only inside its window; a hostile one cannot stall the schedule', async () => {
  const { usableStart } = await import('../src/weather_change_plan.js');
  const now = 1.8e12;
  assert.equal(usableStart(now + 5000, now), true); // a team t0 during the countdown
  assert.equal(usableStart(now - 12 * 60000, now), true); // a late join at the end of a 12 min match
  assert.equal(usableStart(now + WX_CHANGE.wtAheadMs + 1, now), false);
  assert.equal(usableStart(now - WX_CHANGE.wtBehindMs - 1, now), false);
  for (const bad of [NaN, -1, 1e16, '1', null]) assert.equal(usableStart(bad, now), false);
  // a moment far past the schedule's horizon is the last state, found by a bounded search
  const sched = changeSchedule(5, 2, 'clear');
  const t0 = performance.now(), far = changeAt(sched, 1e12);
  assert.ok(performance.now() - t0 < 5 && far.k === 0 && WX_CHANGE.bases.includes(far.a));
  assert.ok(sched.length < 200);
});

test('wire: cleanMsg refuses bad wc / wt of a start and drops prototype keys', async () => {
  const { cleanMsg } = await import('../src/net_validate.js');
  const base = { t: 'start', id: 3, map: 'town', ts: 1e12, wx: 'clear', ws: 5 };
  for (const bad of [{ wc: 3 }, { wc: -1 }, { wc: 1.5 }, { wc: '1' }, { wt: -5 }, { wt: 'x' }, { wt: Infinity }])
    assert.equal(cleanMsg({ ...base, ...bad }), null, JSON.stringify(bad));
  const c = cleanMsg(JSON.parse('{"t":"start","id":3,"map":"town","ts":1,"wc":1,"__proto__":{"wc":2},"constructor":1}'));
  assert.equal(c.wc, 1);
  assert.ok(!Object.hasOwn(c, 'constructor') && !Object.hasOwn(c, '__proto__'));
});

test('team lobby: weather changes and start-clear are host settings, carried by the lobby message and used at start', async () => {
  const { newLobby, applySet, lobbyMessage } = await import('../src/lobby_state.js');
  const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
  let L = newLobby({ map: 'town', wx: 'rain' });
  assert.equal(L.wxc, 'auto');
  assert.equal(L.wxsc, false);
  L = applySet(L, 'wxc', 'stormy');
  L = applySet(L, 'wxsc', true);
  assert.equal(applySet(L, 'wxc', 'hurricane'), L);
  assert.equal(applySet(L, 'wxsc', 'yes'), L);
  const msg = lobbyMessage(L);
  assert.equal(msg.wxc, 'stormy');
  assert.equal(msg.wxsc, true);
  const got = cleanLobbyMsg(msg, 1, 1);
  assert.equal(got.wxc, 'stormy');
  assert.equal(got.wxsc, true);
  assert.equal(cleanLobbyMsg({ ...msg, wxc: 'hurricane' }, 1, 1), null);
  assert.equal(cleanLobbyMsg({ ...msg, wxsc: 'yes' }, 1, 1), null);
  const { wxc, wxsc, ...older } = msg; // a host on an older build
  assert.equal(cleanLobbyMsg(older, 1, 1).wxc, 'auto');
  // the host's start resolves the lobby's choice exactly as the Map sheet's
  const w = withChange({ wx: got.wx, ws: 1 }, { wxChange: got.wxc, wxStartClear: got.wxsc }, 'town');
  assert.deepEqual([w.wx, w.wc], ['clear', 2]);
});

// The player's sight in each changing weather, measured (2026-12-21,
// tools/weather-visibility.mjs --mode=duel, High, 1920x1080): the distance where the soldier keeps a tenth of
// his clear-weather contrast, the shortest over the maps whose sightline reached it (Container Port, Harbour Pier).
const PLAYER_SIGHT = { rain: 111.7, storm: 74.4, fog: 37.5 };

test('fair sight: bots never see further than a player in rain, storm or fog, nor at any moment of a change', async () => {
  const { visionRange } = await import('../src/weather_rules.js');
  const bot = (k) => visionRange(k, PRESETS[k].fog);
  for (const [k, d] of Object.entries(PLAYER_SIGHT)) assert.ok(bot(k) <= d, `${k}: bots ${bot(k).toFixed(1)} m, player ${d} m`);
  // during a change the bots' range is the reciprocal blend of the two ends' (src/weather_change.js _blend), so
  // it stays under the same blend of the player's two measured ends at every moment (the player's own sight in
  // the middle of a change is not measured: this assumes it falls between his two ends the same way)
  const ends = [['rain', 'storm'], ['storm', 'rain'], ['rain', 'fog'], ['fog', 'rain']];
  for (const [a, b] of ends) for (let k = 0; k <= 1.0001; k += 0.1) {
    const range = 1 / ((1 - k) / bot(a) + k / bot(b));
    const player = 1 / ((1 - k) / PLAYER_SIGHT[a] + k / PLAYER_SIGHT[b]);
    assert.ok(range <= player + 1e-6, `${a}>${b} k ${k.toFixed(1)}: bots ${range.toFixed(1)} m, player about ${player.toFixed(1)} m`);
  }
});
