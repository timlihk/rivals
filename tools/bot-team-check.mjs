// Behaviour checks of the team AI in the real page (headless Chrome, offline):
//   node tools/bot-team-check.mjs [--html=preview/team-ai.html] [--case=team|duel|all] [--maps=pier,town]
//     [--secs=75] [--diff=normal] [--ports=8190-8209] (the relay's port range)
//   team: you idle on blue + 3 blue bots vs 4 red bots (mode_tdm teamStart) on each map: both teams lose
//         lives (deaths from the roster ents' life counters), no bot ever damages a teammate (every game.hit
//         call checked with roster.hostile), no console errors, no bot stuck (each living bot with a goal moves
//         within every 15 s window, and no bot stays within 0.5 m for more than 10 s while not in combat),
//         the team's bots spread out (the nearest pair of each team, sampled every 0.5 s from 3 s to 8 s, is
//         > 1.5 m apart in the median sample: two bots that pass close on one lane are fine, a clump is not),
//         both teams fight (each team killed an enemy bot or dealt a kill's worth of damage to enemies)
//   duel: solo vs the soldier on each map: the idle player stands 10-18 m away inside the soldier's view (within
//         45 deg of its facing; failing that anywhere in its view cone 6-22 m away) with a clear line to its eye, and the soldier spots, shoots and kills them. The
//         spot comes from --seed (printed; random when not given), so a failure can be replayed.
// Every window (the 3 s spread, the match length, the 45 s duel, the stuck windows) is game time (__game.time),
// not wall time: the game clamps a frame's step to 50 ms, so a page drawing under 20 fps (a busy GPU shared with
// other headless pages) simulates less than the wall clock shows, and a wall-clock window then judged the bots
// on a fraction of the play it names. A window that cannot reach its game time within the wall cap fails as such.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRelay, openBrowser, waitFor, sleep, root } from './mp-lib.mjs';

const args = process.argv.slice(2);
// --map is accepted for --maps; any other unknown flag stops the run (a mistyped --map=peak used to run pier,town)
export const OPTIONS = ['html', 'case', 'maps', 'map', 'secs', 'diff', 'ports', 'seed', 'dump'];
export function badArgs(list) { return list.filter((a) => !OPTIONS.some((k) => a.startsWith('--' + k + '='))); }
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const html = path.resolve(opt('html', path.join(root, 'preview/team-ai.html')));
const CASE = opt('case', 'all'), MAPS = opt('maps', opt('map', 'pier,town')).split(','), SECS = +opt('secs', '75'), DIFF = opt('diff', 'normal');
const WINDOW = 15, IDLE = 10, SPREAD = 1.5, DUEL = 45, WALL_CAP = 4, fail = [];
const SPREAD_FROM = 3, SPREAD_TO = 8, SPREAD_EVERY = 0.5, KILL_DAMAGE = 100; // game s; KILL_DAMAGE = a full health bar
export const DUEL_SPOT = { rMin: 10, rMax: 18, cone: 45, tries: 400 };
// when the soldier's spawn faces a slope or a wall (peak), the second try takes its whole view cone and 6-22 m
export const DUEL_SPOT_WIDE = { rMin: 6, rMax: 22, cone: 180, tries: 400 };
const DUMP = opt('dump', '');
const SEED = (opt('seed', '') === '' ? (Math.random() * 4294967296) >>> 0 : Number(opt('seed', '0')) >>> 0);
const check = (ok, what) => { if (!ok) fail.push(what); process.stdout.write((ok ? '  ok   ' : '  FAIL ') + what + '\n'); return ok; };

// page side: game.hit recorder, 1 Hz position samples of every combatant
const PAGE = `(() => { const g = __game; if (window.__ck) return 1;
  const K = window.__ck = { bad: [], hits: 0, botHits: 0, samples: [], dmg: [0, 0] };
  const hit = g.hit.bind(g);
  g.hit = (v, dmg, zone, point, w, s, o) => { K.hits++; if (s >= 100) K.botHits++;
    const st = s >= 100 ? g.roster.get(s)?.team : undefined;
    if ((st === 0 || st === 1) && v !== s && g.roster.hostile(s, v)) K.dmg[st] += +dmg || 0;
    if (s && v !== s && !g.roster.hostile(s, v)) {
      const se = g.roster.get(s)?.ent?.body, ve = g.roster.get(v)?.ent?.body;
      K.bad.push([s, v, w, dmg, se ? [se.x, se.z] : null, ve ? [ve.x, ve.z] : null]);
    }
    return hit(v, dmg, zone, point, w, s, o); };
  setInterval(() => { if (g.mode !== 'tdm' || g.state !== 'live' || (g.tdm && g.tdm.counting)) return;
    const last = K.samples.length ? K.samples[K.samples.length - 1][0] : -1e9;
    if (g.time - last < 1) return; const o = {};
    for (const c of g.roster.list) if (c.kind === 'bot') { const e = c.ent; o[c.id] = [e.body.x, e.body.z, e.alive ? 1 : 0, e.life, c.team, e.brain.goal, e.senses.focusId, e.senses.visible ? 1 : 0, e.senses.spotted ? 1 : 0,
      e.brain.dest ? +e.brain.dest.x.toFixed(1) : null, e.brain.dest ? +e.brain.dest.z.toFixed(1) : null, e.path ? e.path.length - e.pi : 0, +Math.hypot(e.body.vx, e.body.vz).toFixed(2)]; }
    K.samples.push([g.time, o]); }, 100);
  return 1; })()`;

const ROSTER = [{ id: 1, n: 'YOU', team: 0, bot: 0 }];
for (let i = 0; i < 7; i++) ROSTER.push({ id: 100 + i, n: 'BOT' + i, team: i < 3 ? 0 : 1, bot: 1, diff: DIFF });

// Page side: the arena first, then the soldiers of the pool, then the match. A soldier asked for before the
// arena exists fails in src/soldier_materials.js, and this page starts from the menu, so the arena is built
// the way the lobby builds it (prepareMatch: packs, arena, soldiers, warm-up). Exported so
// test/bot_team_check_start.test.mjs can run it against a stub page.
export function teamStartExpr(map, roster) {
  const bots = roster.filter((r) => r.bot).length, m = JSON.stringify(map);
  return `(async () => { const g = __game;
    if (typeof g.prepareMatch === 'function') await g.prepareMatch({ map: ${m}, poolCount: ${bots}, team: true });
    else if (typeof g.ensureArenaAsync === 'function') await g.ensureArenaAsync(${m});
    else g.ensureArena(${m});
    await g.ensurePool(${bots});
    return g.teamStart(${JSON.stringify({ map, roster })}); })()`;
}

// Wait until the page's game clock (__game.time) has run `secs` s past `t0` (or `doneExpr` holds). The wall time
// allowed is WALL_CAP times the window plus 30 s. Returns { ok, done, sim, wall } (sim and wall in s).
export async function waitGame(b, t0, secs, { doneExpr = 'false', cap = WALL_CAP, nap = sleep, now = Date.now } = {}) {
  const w0 = now(), limit = (secs * cap + 30) * 1000;
  const probe = `(() => { const t = __game.time - ${t0}; return [t, !!(${doneExpr})]; })()`;
  for (;;) {
    const [sim, done] = await b.ev(probe);
    const wall = (now() - w0) / 1000;
    if (done || sim >= secs) return { ok: true, done, sim, wall };
    if (wall * 1000 >= limit) return { ok: false, done, sim, wall };
    await nap(Math.min(100, Math.max(10, (secs - sim) * 250)));
  }
}

// The median of a list of numbers (NaN for none).
const median = (L) => { if (!L.length) return NaN; const a = [...L].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

// Spread verdict from per-sample nearest-pair distances [[blue, red], ...]: each team's median sample must exceed
// `spread`. A team with fewer than two living bots in a sample (99 m) counts as spread.
export function spreadVerdict(series, spread = SPREAD) {
  const med = [0, 1].map((t) => median(series.map((s) => s[t])));
  return { ok: series.length > 0 && med.every((m) => m > spread), med, min: [0, 1].map((t) => Math.min(...series.map((s) => s[t]))) };
}

// Fight verdict: blue fought if a red bot died or blue bots dealt a kill's worth of damage to enemies, and red
// the same way round. deaths = [blue bot deaths, red bot deaths], dmg = [damage dealt by blue bots, by red bots].
export function fightVerdict(deaths, dmg, killDamage = KILL_DAMAGE) {
  const fought = [deaths[1] > 0 || dmg[0] >= killDamage, deaths[0] > 0 || dmg[1] >= killDamage];
  return { ok: fought[0] && fought[1], fought };
}

// Runs in the page (serialised with toString): a nav node for the idle player in front of the duel soldier,
// rMin..rMax m away, within `cone` deg of its facing (and of its own view cone), with a clear line from its eye
// to the player's chest and head. Never the soldier's own node; null when no spot qualifies. Seeded (mulberry32).
export function duelSpot(g, seed, o) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bot = g.bot, b = bot.body, nav = g.nav, ph = g.physics;
  const half = Math.min(o.cone, bot.diff?.fovPeriph ?? o.cone) * Math.PI / 180, eye = b.y + 1.5;
  for (let i = 0; i < o.tries; i++) {
    const a = bot.yaw + (rnd() * 2 - 1) * half, r = o.rMin + rnd() * (o.rMax - o.rMin);
    const px = b.x - Math.sin(a) * r, pz = b.z - Math.cos(a) * r;
    // the flat nav (nodeIdAt + node views) and the older node-object nav (nodeAt) of earlier builds
    const n = nav.nodeIdAt ? ((id) => (id >= 0 ? nav.node(id) : null))(nav.nodeIdAt(px, b.y, pz, 1)) : nav.nodeAt(px, b.y, pz, 1);
    if (!n) continue;
    const dx = n.x - b.x, dz = n.z - b.z, d = Math.hypot(dx, dz);
    if (d < o.rMin || d > o.rMax + 0.5) continue;
    let off = Math.atan2(-dx, -dz) - bot.yaw;
    off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
    if (off > half) continue;
    if (!ph.los(b.x, eye, b.z, n.x, n.h + 1.2, n.z) || !ph.los(b.x, eye, b.z, n.x, n.h + 1.6, n.z)) continue;
    return { x: n.x, y: n.h, z: n.z, dist: d, angle: off * 180 / Math.PI, tries: i + 1 };
  }
  return null;
}

function stuck(samples) {
  const out = [];
  for (let i = 0; i < samples.length; i++) {
    const [t0, a] = samples[i];
    for (const id of Object.keys(a)) {
      if (!a[id][2]) continue;
      let moved = 0, same = true, j = i;
      for (; j < samples.length && samples[j][0] - t0 <= WINDOW; j++) {
        const b = samples[j][1][id];
        if (!b || !b[2] || b[3] !== a[id][3]) { same = false; break; }
        moved = Math.max(moved, Math.hypot(b[0] - a[id][0], b[1] - a[id][1]));
      }
      if (same && j < samples.length && samples[j - 1][0] - t0 >= WINDOW - 1 && moved < 0.5) out.push(`${id}@${t0.toFixed(0)}s@${a[id][0].toFixed(1)},${a[id][1].toFixed(1)}`);
    }
  }
  return [...new Set(out.map((s) => s.split('@')[0]))].map((id) => out.find((s) => s.startsWith(id + '@')));
}

// The spec's criterion: no bot may stay within 0.5 m for more than 10 s while alive and not in combat.
// "In combat" means the bot has a focus (focusId != 0): it is aware of and engaging a target, so a bot
// legitimately holding a peek/lean angle at a known enemy is exempt, while a bot frozen with no target at
// all is the stuck-bot bug.
function stuckIdle(samples) {
  const out = [];
  for (let i = 0; i < samples.length; i++) {
    const [t0, a] = samples[i];
    for (const id of Object.keys(a)) {
      if (!a[id][2]) continue;
      let moved = 0, combat = false, same = true, j = i;
      for (; j < samples.length && samples[j][0] - t0 <= IDLE; j++) {
        const b = samples[j][1][id];
        if (!b || !b[2] || b[3] !== a[id][3]) { same = false; break; }
        moved = Math.max(moved, Math.hypot(b[0] - a[id][0], b[1] - a[id][1]));
        if (b[6]) combat = true;
      }
      if (same && j < samples.length && samples[j - 1][0] - t0 >= IDLE - 1 && moved < 0.5 && !combat) out.push(`${id}@${t0.toFixed(0)}s@${a[id][0].toFixed(1)},${a[id][1].toFixed(1)}`);
    }
  }
  return [...new Set(out.map((s) => s.split('@')[0]))].map((id) => out.find((s) => s.startsWith(id + '@')));
}

async function team(b, map) {
  process.stdout.write(`team 4v4 on ${map} (${SECS} s, ${DIFF})\n`);
  await b.ev(`(() => { window.__ck.samples = []; window.__ck.bad = []; window.__ck.hits = 0; window.__ck.botHits = 0; return 1; })()`);
  check(await b.ev(teamStartExpr(map, ROSTER)), 'teamStart accepted');
  const cdOk = await waitFor(b, '!!(__game.tdm && !__game.tdm.counting)', 20000);
  check(cdOk, 'team start countdown ended');
  if (!cdOk) throw new Error(`bot-team-check ${map}: team start countdown did not end`);
  const t0 = await b.ev('(() => { window.__ck.samples = []; window.__ck.bad = []; window.__ck.hits = 0; window.__ck.botHits = 0; window.__ck.life0 = {}; for (const c of __game.roster.list) window.__ck.life0[c.id] = c.ent.life; __game.player.frozen = true; return __game.time; })()');
  const NEAREST = `(() => { const g = __game, out = []; for (const t of [0, 1]) { const L = g.roster.list.filter((c) => c.kind === 'bot' && c.team === t && c.ent.alive).map((c) => c.ent.body);
    let m = 99; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) m = Math.min(m, Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z)); out.push(m); } return out; })()`;
  const series = [];
  let wall = 0, clockOk = true;
  for (let at = SPREAD_FROM; at <= SPREAD_TO + 1e-6; at += SPREAD_EVERY) {
    const w = await waitGame(b, t0, at);
    wall += w.wall; clockOk = clockOk && w.ok;
    series.push(await b.ev(NEAREST));
  }
  const sv = spreadVerdict(series);
  check(clockOk, `game clock reached ${SPREAD_TO} s (${wall.toFixed(1)} s wall)`);
  check(sv.ok, `bots spread ${SPREAD_FROM}-${SPREAD_TO} s: median nearest pair blue ${sv.med[0].toFixed(2)} m, red ${sv.med[1].toFixed(2)} m (min ${sv.min.map((m) => m.toFixed(2)).join(' / ')} m, > ${SPREAD} m)`);
  const wm = await waitGame(b, t0, SECS);
  check(wm.ok, `game clock reached ${SECS} s (${wm.sim.toFixed(1)} s game in ${(wall + wm.wall).toFixed(1)} s wall)`);
  const r = await b.ev(`(() => { const g = __game, K = window.__ck, deaths = [0, 0];
    for (const c of g.roster.list) if (c.team >= 0 && c.kind === 'bot') deaths[c.team] += Math.max(0, c.ent.life - K.life0[c.id]) + (c.ent.alive ? 0 : 1);
    return { deaths, dmg: K.dmg, bad: K.bad, hits: K.hits, botHits: K.botHits, samples: K.samples, state: g.state, mode: g.mode, seed: g.weather?.seed, wx: g.weather?.key }; })()`);
  process.stdout.write(`  bot deaths blue ${r.deaths[0]} red ${r.deaths[1]}, damage to enemies by blue ${r.dmg[0].toFixed(0)} red ${r.dmg[1].toFixed(0)}, game.hit calls ${r.hits} (${r.botHits} by bots), state ${r.state}\n`);
  const fv = fightVerdict(r.deaths, r.dmg);
  check(fv.ok, `both teams fought (a kill or ${KILL_DAMAGE} damage each: blue ${fv.fought[0] ? 'yes' : 'no'}, red ${fv.fought[1] ? 'yes' : 'no'})`);
  check(r.bad.length === 0, `no damage between teammates (${r.bad.length} bad: ${JSON.stringify(r.bad.slice(0, 3))})`);
  const st = stuck(r.samples);
  check(st.length === 0, `no bot stuck for ${WINDOW} s (${st.join(' ') || 'none'})`);
  const si = stuckIdle(r.samples);
  check(si.length === 0, `no bot idle > ${IDLE} s within 0.5 m while not in combat (${si.join(' ') || 'none'})`);
  process.stdout.write(`  seed ${r.seed} wx ${r.wx}\n`);
  // --dump=DIR: the game-time samples of every bot ([x, z, alive, life, team, goal, focus, visible, spotted, destX,
  // destZ, path nodes left, speed]) and the verdicts, one JSON file per team match, for replaying a failure by eye
  if (DUMP) {
    fs.mkdirSync(DUMP, { recursive: true });
    const file = path.join(DUMP, `${map}-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify({ map, seed: r.seed, deaths: r.deaths, dmg: r.dmg, spread: series, stuck: st, idle: si, samples: r.samples }));
    process.stdout.write(`  dump ${file}\n`);
  }
  await b.ev('(() => { __game.teamStop(); return 1; })()');
}

async function duel(b, map = 'pier') {
  process.stdout.write(`duel: solo vs the soldier on ${map}\n`);
  await b.ev(`(() => { const g = __game; g.setSetting('map', ${JSON.stringify(map)}); g.startMatch(); return 1; })()`);
  check(await waitFor(b, "__game.state === 'live'", 20000), 'duel went live');
  const spot = await b.ev(`(() => { const g = __game, p = g.player;
    const spot = ${duelSpot.toString()}; const best = spot(g, ${SEED}, ${JSON.stringify(DUEL_SPOT)}) || spot(g, ${SEED}, ${JSON.stringify(DUEL_SPOT_WIDE)});
    if (best) { p.body.x = best.x; p.body.y = best.y + 0.02; p.body.z = best.z; p.body.vx = p.body.vz = 0; }
    p.frozen = true;
    if (window.__dt) clearInterval(window.__dt);
    window.__d = { spotted: false, shots: 0, seed: g.weather.seed, wx: g.weather.key, player: [p.body.x, p.body.z] };
    window.__dt = setInterval(() => { if (g.bot.senses.spotted) __d.spotted = true; __d.shots = g.bot.gun.shots; }, 50);
    return best; })()`);
  check(!!spot, spot ? `idle player placed ${spot.dist.toFixed(1)} m away, ${spot.angle.toFixed(0)} deg off the soldier's facing (seed ${SEED})`
    : `no spot ${DUEL_SPOT_WIDE.rMin}-${DUEL_SPOT_WIDE.rMax} m inside the soldier's view (seed ${SEED})`);
  const t0 = await b.ev('__game.time');
  const wd = await waitGame(b, t0, DUEL, { doneExpr: '!__game.player.alive || __game.state !== "live"' });
  const died = wd.done;
  const d = await b.ev('window.__d');
  process.stdout.write(`  duel ran ${wd.sim.toFixed(1)} s game in ${wd.wall.toFixed(1)} s wall\n`);
  check(d.spotted, 'the soldier spotted the idle player');
  check(d.shots > 0, `the soldier fired (${d.shots} shots)`);
  check(died, `the soldier killed the idle player within ${DUEL} s of game time`);
  if (!wd.done) check(wd.ok, `game clock reached ${DUEL} s (${wd.sim.toFixed(1)} s game in ${wd.wall.toFixed(1)} s wall)`);
  process.stdout.write(`  seed ${d.seed} wx ${d.wx} player@${d.player.map((n) => n.toFixed(1)).join(',')}\n`);
}

// the checks run only from the command line: a test imports teamStartExpr without starting a relay or a browser
const runningAsCli = () => !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (runningAsCli()) {
  const bad = badArgs(args);
  if (bad.length) { process.stdout.write(`unknown option ${bad.join(' ')} (known: ${OPTIONS.map((k) => '--' + k + '=').join(' ')})\n`); process.exit(2); }
  const relay = await startRelay({ html, ports: opt('ports', '8190-8209').split('-').map(Number) });
  const b = await openBrowser('check', { port: relay.port, tmp: relay.tmp, w: 960, h: 540 });
  try {
    await b.ev(PAGE);
    if (CASE === 'team' || CASE === 'all') for (const m of MAPS) await team(b, m);
    if (CASE === 'duel' || CASE === 'all') for (const m of MAPS) await duel(b, m);
    for (const e of b.errors.slice(0, 5)) process.stdout.write('page error: ' + e + '\n');
    check(!b.errors.length, 'no console errors');
  } catch (e) { check(false, 'run: ' + e.message); }
  finally { b.close(); relay.close(); }
  process.stdout.write((fail.length ? `FAILED: ${fail.length}` : 'ALL PASSED') + '\n');
  process.exit(fail.length ? 1 : 0);
}
