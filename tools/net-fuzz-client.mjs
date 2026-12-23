// The browser half of tools/net-fuzz.mjs: random and mutated game messages through every boundary check a
// joining player runs on what a host or peer sends (net_validate.js, net_validate_lobby.js, the specials and
// Hold decoders, the stats report). A check must never throw, must finish quickly, and must never hand on more
// than it was given (a cleaned message is a bounded copy). Pure: no browser, no relay.
import '../test/helpers/map_harness.mjs';
import { mutate, rng, tree } from './net-fuzz-gen.mjs';

const { cleanMsg, senderOk } = await import('../src/net_validate.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { cleanSpecial, cleanBeam } = await import('../src/specials_logic.js');
const { cleanDom } = await import('../src/dom_wire.js');
const { acceptVo } = await import('../src/voice_wire.js');
const { cleanCtf, cleanBases } = await import('../src/ctf_wire.js');
const { snapshotFits } = await import('../src/ctf_net.js');
const { cleanPs } = await import('../src/match_stats.js');
const { cleanName } = await import('../src/names.js');

const pos = [0, 1, 0], state = { x: 1, y: 0, z: 0, yaw: 0, w: 'ar', l: 1 };
const roster = [{ id: 1, n: 'A', team: 0 }, { id: 2, n: 'B', team: 1 }];
export const SEEDS = [
  { t: 'st', ...state, sd: { t: 'd', p: 1 } }, { t: 'S', a: [{ ...state, i: 100 }] },
  { t: 'hit', v: 1, s: 2, l: 1, dmg: 20, w: 'ar', x: 0, z: 0 }, { t: 'fire', w: 'ar', m: pos, e: [pos], s: 2 },
  { t: 'proj', k: 'bolt', w: 'plasma', p: pos, v: pos, id: 1, s: 2 }, { t: 'nade', p: pos, v: pos, id: 1, s: 2 },
  { t: 'dx', r: 1, a: [1, 1], m: [1, 2, 3] }, { t: 'kill', v: 2, s: 1, l: 2, info: { weapon: 'ar' } },
  { t: 'start', id: 1, map: 'pier', mode: 'tdm', roster, rules: { kills: 25, kc: false }, wc: 2, wt: 1e12 },
  { t: 'start', id: 2, map: 'pier', wx: 'rain', ws: 9, wc: 1, wt: 1e12 }, { t: 'round', n: 2, flip: true, ia: 0, ib: 0 },
  { t: 'end', w: 'draw' }, { t: 'opts', map: 'town' }, { t: 'rest', m: 1, v: 100, l: 1, pose: [0, 0, 0] },
  { t: 'lobby', seq: 1, mode: 'tdm', map: 'town', wxc: 'stormy', wxsc: true, size: 2, members: roster, bots: [], rules: { kills: 25, kc: false } },
  { t: 'want', name: '<b>Ben</b>', ready: true }, { t: 'ros', roster }, { t: 'sc', k: [0, 1], tab: [[1, 1, 0, 0]], seq: 2 },
  { t: 'ctf', m: 1, d: [1, 0, 0, 0, 0, 0, 1, 2, 100, 0, 200, 0, 0, 0, 0, 0, 0, -100, 0, 0, 0, 0, 0, 0] },
  { t: 'start', id: 1, map: 'town', mode: 'ctf', roster, rules: { kills: 25 }, bases: [[-20, 0, 0], [20, 0, 0]], caps: 3 },
  { t: 'lobby', seq: 1, mode: 'ctf', map: 'town', size: 2, members: roster, bots: [], rules: { kills: 25, caps: 3 } },
  { t: 'dom', d: [1, 2, 3] }, { t: 'ps', sh: 3, hi: 2, hd: 1, dm: [[1, 5]] }, { t: 'touchPreset', preset: 'mouse' },
  // kill-streak rewards (src/streaks_wire.js): the host's snapshot and a member's request
  { t: 'ks', m: 1, d: { q: 1, p: [[1, 3, 1]], t: [[1, 1, 0, 1, 0, 2, 0, 0, 0, 150, 40, 2, 1, 1]], c: [[2, 1, 0, 3, 0, 4, 1, [1]]], a: [[3, 1, 0, 5, 0, 6, 1, 1]] } },
  { t: 'ku', k: 'strike', p: pos, y: 1 }, { t: 'ku', k: 'hurt', o: 1, s: 2, dmg: 30, w: 'ar' },
  { t: 'vo', s: 100, k: 0, m: 1, p: pos },
  { t: 'start', id: 2, map: 'pier', noAssist: true }, { t: 'lobby', seq: 2, mode: 'tdm', map: 'town', size: 2, members: roster, bots: [], rules: { kills: 25, noAssist: true } },
  { t: 'me', rows: [[1, 2, 1, 250, 30, 12, 3, 40, 2, 95], [2, 1, 2, 120, 25, 8, 1, 15, 1, 80]] },
  { t: 'end', mode: 'tdm', win: 0, sc: { k: [1, 0], tab: [[1, 1, 0, 0]], seq: 2 }, st: [[1, 100, 4, 2, 1]], mx: [[1, 1, 30, 1, 60, 0, 0, 0]] },
].map((d) => ({ ...d, ts: 1 }));

const AMPLIFY = 4; // a state entry of ~50 bytes comes out at ~150 with its defaults
const roster2 = { get: (id) => ([1, 2, 100].includes(id) ? { owner: id === 100 ? 1 : id } : null) };
const voRoster = { get: (id) => (id === 100 ? { kind: 'bot', owner: 1, ent: { alive: true } } : null) };
const size = (v) => { try { return JSON.stringify(v)?.length ?? 0; } catch { return Infinity; } };

// every check over one input; returns the largest output size seen (or throws: the caller records it)
function checkAll(d) {
  let out = 0;
  const c = cleanMsg(d);
  out = Math.max(out, size(c));
  if (c) senderOk(c, 2, roster2, 1, 'tdm', [{ id: 1 }, { id: 2 }]);
  if (c && c.t === 'vo') out = Math.max(out, size(acceptVo(c, { roster: voRoster, hostId: 1, from: 1, last: new Map(),
    budget: new Map(), now: 1, matchId: 1, live: true, bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 } })));
  const ctf = cleanCtf(d?.d);
  if (ctf) snapshotFits(ctf, { m: d.m, id: 1, ts: d.ts, lastTs: 0, has: (id) => !!roster2.get(id), bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 } });
  out = Math.max(out, size(cleanLobbyMsg(d, 1, 1)), size(cleanLobbyMsg(d, 2, 1)));
  for (const k of ['g', 'd', 's']) out = Math.max(out, size(cleanSpecial(d?.sd ?? d, k)));
  out = Math.max(out, size(cleanBeam(d?.sb ?? d)), size(cleanDom(d?.d ?? d)), size(cleanCtf(d?.d ?? d)), size(cleanBases(d?.bases ?? d)), size(cleanPs(d)), size(cleanName(d?.name)));
  return out;
}

// cases: how many inputs; seed: the run; returns { cases, errors: [{ input, error }], grew, ms }
export function fuzzClient({ cases = 20000, seed = 1 } = {}) {
  const r = rng(seed), errors = [], grew = [];
  const t0 = performance.now();
  for (let i = 0; i < cases; i++) {
    const d = r.int(5) === 0 ? tree(r, 5) : mutate(r, mutate(r, r.pick(SEEDS)));
    const inSize = size(d);
    try {
      const out = checkAll(d);
      // a cleaned copy may fill in defaults (ST_DEFAULTS: about 100 bytes per state, at most L.bundle states
      // in one 'S'); more than AMPLIFY times the input is amplification
      if (out > inSize * AMPLIFY + 400) grew.push({ input: d, out, inSize });
    } catch (e) { errors.push({ input: d, error: String(e && e.stack || e).slice(0, 300) }); }
  }
  return { cases, errors: errors.slice(0, 20), errorCount: errors.length, grew: grew.slice(0, 5), grewCount: grew.length,
    ms: Math.round(performance.now() - t0) };
}
