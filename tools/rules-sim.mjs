// Deterministic CLI combat simulator built on tools/rules-sim-core.mjs.
// Runs bot-vs-bot primary weapon round-robins or scripted-human-vs-bot survival benchmarks across
// maps, difficulties and rule presets (`standard` vs `realistic`).
//
// Usage:
//   node tools/rules-sim.mjs [--mode=botvbot|humanvbot] [--weapons=all|bullets|ar,m4a1,...]
//     [--maps=pier,town] [--diffs=easy,normal,hard] [--rules=standard,realistic]
//     [--rounds=10] [--seed=20261209] [--maxSec=45] [--weather=clear]
//     [--grenades] [--botDmgMul=1] [--botReactMul=1] [--botErrMul=1]
//     [--out=preview/sim.json] [--json]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ALL_PRIMARIES, BULLET_PRIMARIES, SIM_DIFFS, SIM_RULES, runFight,
} from './rules-sim-core.mjs';

const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function resolveWeapons(spec) {
  if (!spec || spec === 'all') return [...ALL_PRIMARIES];
  if (spec === 'bullets') return [...BULLET_PRIMARIES];
  return spec.split(',').map((s) => s.trim()).filter(Boolean);
}

// Build unordered weapon pairs [a, b] with a < b (every primary against every other).
export function weaponPairs(list) {
  const pairs = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      pairs.push([list[i], list[j]]);
    }
  }
  return pairs;
}

export function summarizeRounds(rows) {
  const n = rows.length;
  const winsA = rows.filter((r) => r.winner === 'A').length;
  const winsB = rows.filter((r) => r.winner === 'B').length;
  const bothDie = rows.filter((r) => r.bothDie).length;
  const timeouts = rows.filter((r) => r.timedOut).length;
  const draws = rows.filter((r) => r.winner === 'draw').length;
  const decisive = rows.filter((r) => r.winner === 'A' || r.winner === 'B');
  const firstHit = rows.map((r) => r.timeToFirstHit).filter((v) => v !== null);
  const ttk = rows.map((r) => r.timeToKill).filter((v) => v !== null);
  const fstk = rows.map((r) => r.firstShotToKill).filter((v) => v !== null);
  const shotsKill = rows.map((r) => r.shotsFiredPerKill).filter((v) => v !== null);
  const dist = rows.map((r) => r.engagementDistance).filter((v) => v !== null);
  const roundLen = rows.map((r) => r.roundLength);
  const under3s = decisive.filter((r) => r.roundLength < 3).length;
  const headKills = decisive.filter((r) => r.killZone === 'head').length;

  let totalHits = 0, headHits = 0, penHits = 0;
  let crouchHits = 0, crouchHeads = 0, standHits = 0, standHeads = 0;
  for (const r of rows) {
    totalHits += r.zoneCounts.head + r.zoneCounts.body + r.zoneCounts.limb;
    headHits += r.zoneCounts.head;
    penHits += r.penHits;
    const ch = r.crouchZones.head + r.crouchZones.body + r.crouchZones.limb;
    const sh = r.standZones.head + r.standZones.body + r.standZones.limb;
    crouchHits += ch; crouchHeads += r.crouchZones.head;
    standHits += sh; standHeads += r.standZones.head;
  }

  // humanvbot survival fields
  const deathsA = rows.filter((r) => r.aDead);
  const survDeathA = deathsA.map((r) => r.survivalA);
  const survAllA = rows.map((r) => r.survivalA);
  const survAfterHitA = rows.map((r) => r.survivalAfterFirstHitA).filter((v) => v !== null);
  const firstHitTakenA = rows.map((r) => r.timeToFirstHitTakenA).filter((v) => v !== null);

  return {
    rounds: n,
    decisive: decisive.length,
    winsA, winsB, draws, timeouts, bothDie,
    winRateA: decisive.length ? winsA / decisive.length : null,
    winRateAllA: n ? winsA / n : null,
    bothDieRate: n ? bothDie / n : null,
    timeoutRate: n ? timeouts / n : null,
    timeToFirstHit: mean(firstHit),
    timeToKill: mean(ttk),
    firstShotToKill: mean(fstk),
    shotsFiredPerKill: mean(shotsKill),
    engagementDistance: mean(dist),
    roundLength: mean(roundLen),
    roundLengthMedian: median(roundLen),
    under3sRate: decisive.length ? under3s / decisive.length : null,
    headshotKillRate: decisive.length ? headKills / decisive.length : null,
    headHitRate: totalHits ? headHits / totalHits : null,
    crouchHeadHitRate: crouchHits ? crouchHeads / crouchHits : null,
    standHeadHitRate: standHits ? standHeads / standHits : null,
    penetrationHitRate: totalHits ? penHits / totalHits : null,
    playerWinRate: n ? winsA / n : null,
    playerDeathRate: n ? deathsA.length / n : null,
    playerSurvivalDeath: mean(survDeathA),
    playerSurvivalDeathMedian: median(survDeathA),
    playerSurvivalAll: mean(survAllA),
    survivalAfterFirstHit: mean(survAfterHitA),
    survivalAfterFirstHitMedian: median(survAfterHitA),
    timeToFirstHitTaken: mean(firstHitTakenA),
    under1sAfterHitRate: survAfterHitA.length ? survAfterHitA.filter((v) => v < 1).length / survAfterHitA.length : null,
    under3sDeathRate: n ? deathsA.filter((r) => r.survivalA < 3).length / n : null,
  };
}

// Aggregate per-weapon metrics across all matchups (for a given slice of pair cells).
export function aggregateByWeapon(cells, weaponsList) {
  const byW = {};
  for (const w of weaponsList) {
    byW[w] = {
      weapon: w, fights: 0, wins: 0, losses: 0, draws: 0, timeouts: 0, bothDie: 0,
      decisive: 0,
      firstHitSum: 0, firstHitN: 0,
      ttkSum: 0, ttkN: 0,
      shotsKillSum: 0, shotsKillN: 0,
      distSum: 0, distN: 0,
      roundLenSum: 0, roundLenN: 0,
      under3sN: 0,
      headKills: 0,
      totalHits: 0, headHits: 0, penHits: 0,
      crouchHits: 0, crouchHeads: 0, standHits: 0, standHeads: 0,
    };
  }
  const addSide = (acc, r, isA) => {
    acc.fights++;
    const won = isA ? r.winner === 'A' : r.winner === 'B';
    const lost = isA ? r.winner === 'B' : r.winner === 'A';
    if (won) { acc.wins++; acc.decisive++; }
    else if (lost) { acc.losses++; acc.decisive++; }
    else acc.draws++;
    if (r.timedOut) acc.timeouts++;
    if (r.bothDie) acc.bothDie++;
    if (r.timeToFirstHit !== null) { acc.firstHitSum += r.timeToFirstHit; acc.firstHitN++; }
    if (r.timeToKill !== null) { acc.ttkSum += r.timeToKill; acc.ttkN++; }
    if (won && r.shotsFiredPerKill !== null) { acc.shotsKillSum += r.shotsFiredPerKill; acc.shotsKillN++; }
    if (r.engagementDistance !== null) { acc.distSum += r.engagementDistance; acc.distN++; }
    acc.roundLenSum += r.roundLength; acc.roundLenN++;
    if ((won || lost) && r.roundLength < 3) acc.under3sN++;
    if (won && r.killZone === 'head') acc.headKills++;
    const th = r.zoneCounts.head + r.zoneCounts.body + r.zoneCounts.limb;
    acc.totalHits += th; acc.headHits += r.zoneCounts.head; acc.penHits += r.penHits;
    acc.crouchHits += r.crouchZones.head + r.crouchZones.body + r.crouchZones.limb;
    acc.crouchHeads += r.crouchZones.head;
    acc.standHits += r.standZones.head + r.standZones.body + r.standZones.limb;
    acc.standHeads += r.standZones.head;
  };
  for (const cell of cells) {
    for (const r of cell.rawRows) {
      if (byW[r.weaponA]) addSide(byW[r.weaponA], r, true);
      if (byW[r.weaponB]) addSide(byW[r.weaponB], r, false);
    }
  }
  return Object.values(byW).map((a) => ({
    weapon: a.weapon,
    fights: a.fights,
    decisive: a.decisive,
    wins: a.wins,
    losses: a.losses,
    draws: a.draws,
    timeouts: a.timeouts,
    winRate: a.decisive ? a.wins / a.decisive : null,
    winRateAll: a.fights ? a.wins / a.fights : null,
    bothDieRate: a.fights ? a.bothDie / a.fights : null,
    timeoutRate: a.fights ? a.timeouts / a.fights : null,
    timeToFirstHit: a.firstHitN ? a.firstHitSum / a.firstHitN : null,
    timeToKill: a.ttkN ? a.ttkSum / a.ttkN : null,
    shotsFiredPerKill: a.shotsKillN ? a.shotsKillSum / a.shotsKillN : null,
    engagementDistance: a.distN ? a.distSum / a.distN : null,
    roundLength: a.roundLenN ? a.roundLenSum / a.roundLenN : null,
    under3sRate: a.decisive ? a.under3sN / a.decisive : null,
    headshotKillRate: a.wins ? a.headKills / a.wins : null,
    headHitRate: a.totalHits ? a.headHits / a.totalHits : null,
    crouchHeadHitRate: a.crouchHits ? a.crouchHeads / a.crouchHits : null,
    standHeadHitRate: a.standHits ? a.standHeads / a.standHits : null,
    penetrationHitRate: a.totalHits ? a.penHits / a.totalHits : null,
  }));
}

export function runSimulation(opts = {}) {
  const maps = opts.maps || ['pier', 'town'];
  const diffs = opts.diffs || SIM_DIFFS;
  const rulesList = opts.rules || SIM_RULES;
  const weapons = opts.weapons || ALL_PRIMARIES;
  const rounds = opts.rounds ?? 6;
  const seed = opts.seed ?? 20261209;
  const maxSec = opts.maxSec ?? 45;
  const weather = opts.weather || 'clear';
  const mode = opts.mode || 'botvbot';
  const noGrenades = opts.noGrenades ?? (mode === 'botvbot');
  const botDmgMulOverride = opts.botDmgMulOverride ?? null;
  const botReactMul = opts.botReactMul ?? 1;
  const botErrMul = opts.botErrMul ?? 1;

  const cells = [];
  const pairs = mode === 'botvbot'
    ? weaponPairs(weapons)
    : weapons.map((w) => [opts.playerWeapon || 'ar', w]);

  for (const map of maps) {
    for (const rules of rulesList) {
      for (const diff of diffs) {
        for (const [weaponA, weaponB] of pairs) {
          const rawRows = [];
          for (let i = 0; i < rounds; i++) {
            rawRows.push(runFight({
              map, rules, diff, weaponA, weaponB, seed, roundIdx: i, maxSec, weather,
              mode, noGrenades, botDmgMulOverride, botReactMul, botErrMul,
            }));
          }
          cells.push({
            map, rules, diff, weaponA, weaponB,
            summary: summarizeRounds(rawRows),
            rawRows,
          });
        }
      }
    }
  }

  // Group summaries by (rules) and (rules, diff) and (rules, map).
  const bySlice = {};
  for (const rules of rulesList) {
    const rCells = cells.filter((c) => c.rules === rules);
    bySlice[rules] = mode === 'botvbot'
      ? aggregateByWeapon(rCells, weapons)
      : summarizeRounds(rCells.flatMap((c) => c.rawRows));
    for (const diff of diffs) {
      const dCells = rCells.filter((c) => c.diff === diff);
      bySlice[`${rules}:${diff}`] = mode === 'botvbot'
        ? aggregateByWeapon(dCells, weapons)
        : summarizeRounds(dCells.flatMap((c) => c.rawRows));
    }
    for (const map of maps) {
      const mCells = rCells.filter((c) => c.map === map);
      bySlice[`${rules}:map:${map}`] = mode === 'botvbot'
        ? aggregateByWeapon(mCells, weapons)
        : summarizeRounds(mCells.flatMap((c) => c.rawRows));
    }
  }

  // Compact JSON strips rawRows unless caller asks for them in memory.
  const compactCells = cells.map(({ rawRows, ...rest }) => rest);
  return {
    meta: {
      mode, maps, diffs, rules: rulesList, weapons, pairsCount: pairs.length,
      roundsPerCell: rounds, totalRounds: cells.length * rounds, seed, maxSec, weather,
      noGrenades, botDmgMulOverride, botReactMul, botErrMul,
    },
    slices: bySlice,
    cells: compactCells,
  };
}

function formatBotSummary(res) {
  const f = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
  const pct = (v) => (v == null ? '—' : (v * 100).toFixed(1) + '%');
  const lines = [
    `# rules-sim (${res.meta.mode}) — ${res.meta.roundsPerCell} rounds/cell, ${res.meta.totalRounds} total rounds, seed=${res.meta.seed}`,
    `Maps: ${res.meta.maps.join(', ')} | Diffs: ${res.meta.diffs.join(', ')} | Weather: ${res.meta.weather} | Grenades: ${!res.meta.noGrenades}`,
    '',
  ];
  for (const r of res.meta.rules) {
    lines.push(`## Preset: ${r} (aggregated across ${res.meta.maps.join('+')} × ${res.meta.diffs.join('/')})`, '');
    lines.push('| Weapon | Fights | Win% (dec) | 1stHit s | TTK s | Shots/kill | Dist m | BothDie | Round s | <3s % | HeadKill% |');
    lines.push('|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|');
    const rows = [...res.slices[r]].sort((a, b) => (b.winRate ?? -1) - (a.winRate ?? -1));
    for (const x of rows) {
      lines.push(`| ${x.weapon} | ${x.fights} | ${pct(x.winRate)} | ${f(x.timeToFirstHit)} | ${f(x.timeToKill)} | ${f(x.shotsFiredPerKill, 1)} | ${f(x.engagementDistance, 1)} | ${pct(x.bothDieRate)} | ${f(x.roundLength)} | ${pct(x.under3sRate)} | ${pct(x.headshotKillRate)} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function formatHumanSummary(res) {
  const f = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
  const pct = (v) => (v == null ? '—' : (v * 100).toFixed(1) + '%');
  const lines = [
    `# rules-sim (humanvbot scripted stand-in) — ${res.meta.roundsPerCell} rounds/cell, ${res.meta.totalRounds} total rounds`,
    '',
    '| Preset | Diff | Rounds | Player Win% | Death% | Surv (death) s | Median s | 1st Hit Taken s | Answer Window s | <1s After Hit | <3s Death |',
    '|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|',
  ];
  for (const r of res.meta.rules) {
    for (const d of res.meta.diffs) {
      const s = res.slices[`${r}:${d}`];
      lines.push(`| ${r} | ${d} | ${s.rounds} | ${pct(s.playerWinRate)} | ${pct(s.playerDeathRate)} | ${f(s.playerSurvivalDeath)} | ${f(s.playerSurvivalDeathMedian)} | ${f(s.timeToFirstHitTaken)} | ${f(s.survivalAfterFirstHit)} | ${pct(s.under1sAfterHitRate)} | ${pct(s.under3sDeathRate)} |`);
    }
  }
  return lines.join('\n');
}

// ----------------------------------------------------------------------------------------------- cli
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const arg = (k, def = null) => {
    const hit = args.find((a) => a.startsWith('--' + k + '='));
    return hit ? hit.slice(k.length + 3) : def;
  };
  const numArg = (k, def) => {
    const v = arg(k, null);
    return v === null ? def : Number(v);
  };
  const mode = arg('mode', 'botvbot');
  const out = arg('out', null);
  const res = runSimulation({
    mode,
    maps: arg('maps', 'pier,town').split(','),
    diffs: arg('diffs', SIM_DIFFS.join(',')).split(','),
    rules: arg('rules', SIM_RULES.join(',')).split(','),
    weapons: resolveWeapons(arg('weapons', 'all')),
    playerWeapon: arg('playerWeapon', 'ar'),
    rounds: numArg('rounds', 6),
    seed: numArg('seed', 20261209),
    maxSec: numArg('maxSec', 45),
    weather: arg('weather', 'clear'),
    noGrenades: args.includes('--grenades') ? false : mode === 'botvbot',
    botDmgMulOverride: arg('botDmgMul', null) === null ? null : Number(arg('botDmgMul')),
    botReactMul: numArg('botReactMul', 1),
    botErrMul: numArg('botErrMul', 1),
  });
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(res, null, 1));
  }
  if (args.includes('--json')) {
    process.stdout.write(JSON.stringify(res, null, 1) + '\n');
  } else {
    process.stdout.write((mode === 'humanvbot' ? formatHumanSummary(res) : formatBotSummary(res)) + '\n');
  }
}
