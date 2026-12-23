// Realistic-vs-Standard balance audit tables and data (imported by tools/balance-audit.mjs --rules=realistic).
// Every calculation calls the shipped game functions directly rather than re-implementing them:
//   - Damage & falloff: realDamage (src/ballistics_real.js), falloff (src/ballistics_math.js),
//     isArmed / impactDamage (src/ballistics_arm.js)
//   - Flight & drop: timeOfFlight / dropAtRange (src/ballistics_flight.js) for Standard,
//     realProfile / trajectory (src/ballistics_real.js) for Realistic, dropAt (src/arc_math.js) for projectiles
//   - Wind: WIND.presets (src/config_world.js) passed to trajectory()
//   - Penetration: resolveImpact (src/penetration.js) + coverTag (src/ballistics_cover.js) for Standard,
//     penetrateReal + realCoverTag (src/ballistics_real.js) for Realistic
import { WEAPONS, PLAYER, BALLISTICS } from '../src/config.js';
import { ROUNDS } from '../src/config_ballistics.js';
import { REAL_PEN, REAL_FLIGHT, RULE_PRESETS } from '../src/config_rules.js';
import { realDamage, realProfile, trajectory, penetrateReal, realCoverTag } from '../src/ballistics_real.js';
import { falloff } from '../src/ballistics_math.js';
import { FLIGHT_CLASSES, timeOfFlight, dropAtRange } from '../src/ballistics_flight.js';
import { dropAt } from '../src/arc_math.js';
import { resolveImpact, COVER_MATERIALS } from '../src/penetration.js';
import { coverTag } from '../src/ballistics_cover.js';
import { isArmed, impactDamage } from '../src/ballistics_arm.js';
import { WIND } from '../src/config_world.js';
import { GRAPPLE, DRONE, SHRINK } from '../src/config_specials.js';
import { LOCK } from '../src/config_special.js';

export const REAL_RANGES = [10, 25, 50, 100, 150];
const MAX_DISPLAY_TTK = 99;
const EPS = 1e-9;

export const reloadCost = (w) => w.reloadEmpty ?? w.reload ?? 0;

// Longest distance at which the weapon can still hurt anything.
export function reachOf(w) {
  if (w.id === 'grapple') return GRAPPLE.range;
  if (w.id === 'drone') return DRONE.maxRange;
  if (w.id === 'shrink') return SHRINK.range;
  if (w.melee) return w.range ?? 2.5;
  if (w.arc) return w.arc.range;
  if (w.flame) return w.flame.range;
  if (w.projectile === 'nade40') return w.speed * (w.fuse ?? 0) + (w.radius ?? 0);
  if (w.projectile === 'homing') return LOCK.range;
  if (w.projectile === 'charge') return 16;                       // thrown by hand; the AI throws inside 7..16 m
  if (w.projectile) return w.speed * (w.life ?? 1.6);
  if (w.beam || w.muzzleVel) return 450;                          // hitscan / BALLISTICS.maxDist
  return Infinity;
}

// Delay before the first round can leave: barrel spin-up, and the lock-on a homing pod must hold.
export function readyTime(w) {
  return (w.spinUp ?? 0) + (w.projectile === 'homing' ? LOCK.time : 0);
}

// Seconds added by the reloads fired inside a burst of `shots` trigger pulls.
export function reloadInside(w, shots) {
  if (!(w.mag > 0) || !(reloadCost(w) > 0) || shots < 2) return 0;
  if (w.shellReload) return Math.max(0, shots - w.mag) * w.reload;
  if (w.mag === 1) return (shots - 1) * Math.max(0, reloadCost(w) - w.interval);
  return Math.floor((shots - 1) / w.mag) * reloadCost(w);
}

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '—');
const f3 = (x) => (Number.isFinite(x) ? x.toFixed(3) : '—');
const htk = (dmg) => (dmg > 0 ? Math.ceil(PLAYER.hp / dmg - EPS) : Infinity);
const fireTime = (w, shots) => (Number.isFinite(shots) && shots > 0 ? (shots - 1) * w.interval + reloadInside(w, shots) : Infinity);

// Flight time (s) and drop (m) for one weapon at range d under 'standard' or 'realistic'.
// Bullet drop in Realistic is below the zeroed sight line (negative = above sight line before zero).
export function flightAndDropOf(w, d, rulesId) {
  if (w.melee || w.arc || w.flame || w.beam) return { flight: 0, drop: 0, speed: null };
  if (w.muzzleVel) {
    const round = ROUNDS[w.id] || w;
    if (rulesId === 'realistic' && RULE_PRESETS.realistic.flight) {
      const p = realProfile(round.calibre);
      const tr = p ? trajectory(p, d) : null;
      return tr ? { flight: tr.t, drop: tr.drop, speed: tr.speed } : { flight: Infinity, drop: Infinity, speed: 0 };
    }
    const t = timeOfFlight(d, round.muzzleVel, round.dragRate);
    const drop = dropAtRange(d, round.muzzleVel, round.dragRate, round.gravity);
    return { flight: t ?? Infinity, drop: drop ?? Infinity, speed: round.muzzleVel * Math.exp(-round.dragRate * d) };
  }
  if (w.projectile) {
    const t = d / w.speed;
    const drop = dropAt(d, w.speed, w.gravity || 0);
    return { flight: t, drop, speed: w.speed };
  }
  return { flight: 0, drop: 0, speed: null };
}

// Per-weapon lethality, shots to kill and TTK (body / head / limb) across distances under one rule preset.
export function auditWeaponRules(w, rulesId, distances = REAL_RANGES) {
  const reach = reachOf(w);
  const dd = rulesId === 'realistic' ? realDamage(w) : w;
  const pellets = w.pellets ?? 1;
  const ready = readyTime(w);
  const rows = distances.map((d) => {
    if (d > reach) return { d, far: true };
    const unarmed = !isArmed(d, w);
    const base = unarmed ? impactDamage(w) : dd.dmg;
    const fall = falloff(dd, d);
    const dmgBody = base * fall;
    const dmgHead = base * (dd.head ?? 1) * fall;
    const dmgLimb = base * (dd.limb ?? 1) * fall;
    const shotsB = htk(dmgBody * pellets);
    const shotsH = htk(dmgHead * pellets);
    const shotsL = htk(dmgLimb * pellets);
    const { flight, drop, speed } = flightAndDropOf(w, d, rulesId);
    return {
      d, far: false, unarmed, fall,
      dmgBody, dmgHead, dmgLimb,
      pelletShotsB: htk(dmgBody), pelletShotsH: htk(dmgHead), pelletShotsL: htk(dmgLimb),
      shotsB, shotsH, shotsL,
      ttkB: flight + ready + fireTime(w, shotsB),
      ttkH: flight + ready + fireTime(w, shotsH),
      ttkL: flight + ready + fireTime(w, shotsL),
      flight, drop, speed,
    };
  });
  return {
    id: w.id, name: w.name, short: w.short, cls: w.cls, pellets,
    rulesId, reach, ready, interval: w.interval, mag: w.mag,
    calibre: (ROUNDS[w.id] || w).calibre || null,
    rows,
  };
}

export function auditAllRules(distances = REAL_RANGES) {
  return Object.values(WEAPONS).map((w) => ({
    id: w.id,
    name: w.name,
    standard: auditWeaponRules(w, 'standard', distances),
    realistic: auditWeaponRules(w, 'realistic', distances),
  }));
}

export function calibres() {
  return [...new Set(Object.values(ROUNDS).map((r) => r.calibre))];
}

// Bullet flight time (s), drop (m) and residual speed (m/s) per calibre: Standard vs Realistic.
export function ballisticsCompare(distances = REAL_RANGES) {
  return calibres().map((cal) => {
    const key = Object.keys(ROUNDS).find((k) => ROUNDS[k].calibre === cal);
    const std = ROUNDS[key];
    const real = realProfile(cal);
    const rows = distances.map((d) => {
      const sT = timeOfFlight(d, std.muzzleVel, std.dragRate);
      const sD = dropAtRange(d, std.muzzleVel, std.dragRate, std.gravity);
      const r = trajectory(real, d);
      return {
        d,
        standard: { t: sT, drop: sD },
        realistic: r ? { t: r.t, drop: r.drop, speed: r.speed } : null,
      };
    });
    return {
      calibre: cal,
      standard: { muzzleVel: std.muzzleVel, dragRate: std.dragRate, gravity: std.gravity },
      realistic: { muzzleVel: real.muzzleVel, bc: real.bc, zero: real.zero, zeroAngleMrad: real.zeroAngle * 1000 },
      rows,
    };
  });
}

// Wind drift (m) for each weather preset in WIND.presets under Realistic (Standard applies no bullet wind).
export function windDriftCompare(distances = REAL_RANGES) {
  const weather = Object.entries(WIND.presets).map(([key, p]) => ({ key, speed: p.speed, gust: p.gust }));
  return calibres().map((cal) => {
    const prof = realProfile(cal);
    const byWeather = weather.map((wx) => ({
      weather: wx.key,
      speed: wx.speed,
      rows: distances.map((d) => {
        const tr = trajectory(prof, d, { wind: [0, wx.speed] });
        return { d, driftM: tr ? tr.drift : null };
      }),
    }));
    return { calibre: cal, byWeather };
  });
}

// Representative map cover solids across pier, town, hkcentral, namwai, school (verified via map_harness.mjs).
export const MAP_COVER_CASES = [
  { name: 'glass pane', surface: 'glass', material: 'glass', size: [2, 1.5, 0.02], thickness: 0.02 },
  { name: 'plasterboard wall (town)', surface: 'plasterboard', material: 'plasterboard', cover: 'plasterboard', size: [4, 3, 0.30], thickness: 0.30 },
  { name: 'wood plank / crate (pier, town)', surface: 'wood', material: 'wood', size: [1.5, 1.0, 0.144], thickness: 0.144 },
  { name: 'wood timber block (pier, school)', surface: 'wood', material: 'wood', size: [2, 0.62, 1.2], thickness: 0.62 },
  { name: 'sheet metal container (pier, hkcentral)', surface: 'sheet metal', material: 'metal', size: [6, 2.5, 0.12], thickness: 0.12 },
  { name: 'sheet metal shutter / car (pier, school)', surface: 'sheet metal', material: 'metal', size: [3, 1.4, 0.30], thickness: 0.30 },
  { name: 'rubber tyre / bumper (pier, town, hkcentral)', surface: 'rubber', material: 'rubber', size: [1.2, 0.6, 0.6], thickness: 0.60 },
  { name: 'sandbag / dirt berm (town)', surface: 'dirt', material: 'dirt', size: [2.5, 0.62, 1.0], thickness: 0.62 },
  { name: 'brick wall (0.24 m)', surface: 'brick', material: 'brick', wallFinish: 'brick', size: [4, 3, 0.24], thickness: 0.24 },
  { name: 'brick pillar (namwai)', surface: 'brick', material: 'brick', wallFinish: 'brick', size: [0.92, 3, 0.92], thickness: 0.92 },
  { name: 'concrete block (town, hkcentral)', surface: 'concrete', material: 'concrete', size: [4, 3, 0.20], thickness: 0.20 },
  { name: 'concrete house wall (town, school)', surface: 'concrete', material: 'concrete', size: [4, 3, 0.30], thickness: 0.30 },
  { name: 'thick concrete (school, hkcentral)', surface: 'concrete', material: 'concrete', size: [4, 3, 0.40], thickness: 0.40 },
  { name: 'core concrete wall (pier, town, hkcentral)', surface: 'concrete', material: 'concrete', size: [4, 3, 0.50], thickness: 0.50 },
  { name: 'stone wall thin (town, hkcentral)', surface: 'stone', material: 'stone', size: [4, 2, 0.14], thickness: 0.14 },
  { name: 'stone wall thick (town, hkcentral, namwai)', surface: 'stone', material: 'stone', size: [4, 2, 0.40], thickness: 0.40 },
  { name: 'steel plate (pier, town, school)', surface: 'steel plate', material: 'metal', size: [2, 1.5, 0.50], thickness: 0.50 },
  { name: 'ground / >= 1 m solid (all maps)', surface: 'wood', material: 'wood', size: [4, 1.0, 4], thickness: 1.0 },
];

function boxFromCase(c) {
  const [sx, sy, sz] = c.size;
  return { minX: 0, maxX: sx, minY: 0, maxY: sy, minZ: 0, maxZ: sz, surface: c.surface, material: c.material, cover: c.cover, wallFinish: c.wallFinish };
}

// Evaluate Standard penetration via coverTag + resolveImpact (same path as src/ballistics_cover.js).
export function standardPenetration(calibre, boxCase) {
  const box = boxFromCase(boxCase);
  const tag = coverTag(box, box.surface);
  if (tag === 'concrete' || tag === 'steel plate') return { tag, pass: false, ratio: 0 };
  const res = resolveImpact({ calibre, material: tag, thickness: boxCase.thickness, incidence: 0, energyFraction: 1, seed: 1 }, {});
  const pass = res.penetrates && res.exitEnergyFraction > BALLISTICS.minLeft;
  return { tag, pass, ratio: pass ? res.exitEnergyFraction : 0 };
}

// Evaluate Realistic penetration via realCoverTag + penetrateReal (same path as src/ballistics_cover.js).
export function realisticPenetration(calibre, boxCase) {
  const box = boxFromCase(boxCase);
  const tag = realCoverTag(box, box.surface);
  const res = penetrateReal(calibre, tag, boxCase.thickness, 1, {});
  return { tag, pass: res.pass, ratio: res.ratio, budget: res.budget, cost: res.cost };
}

// Max single-wall thickness (m) pierceable at muzzle energy per calibre and cover tag.
export function penetrationBudgetCompare() {
  const cals = calibres();
  const tags = Object.keys(REAL_PEN.factor);
  const stdTagFor = {
    glass: 'glass', plasterboard: 'plasterboard', 'thin wood': 'thin wood', 'sheet metal': 'sheet metal',
    rubber: 'concrete', 'sandbag/dirt': 'concrete', brick: 'concrete', concrete: 'concrete',
    stone: 'concrete', 'steel plate': 'steel plate', water: 'concrete', ground: 'thin wood',
  };
  return tags.map((tag) => {
    const rFactor = REAL_PEN.factor[tag];
    const sTag = stdTagFor[tag];
    const sCost = COVER_MATERIALS[sTag];
    const perCal = Object.fromEntries(cals.map((cal) => {
      const budget = REAL_PEN.budget[cal] || 0;
      const maxRealM = Number.isFinite(rFactor) && rFactor > 0 ? budget / (rFactor * 1000) : 0;
      const fc = FLIGHT_CLASSES[cal];
      const maxStdM = tag === 'ground' ? Infinity
        : (Number.isFinite(sCost) && sCost > 0 && sTag !== 'concrete' && sTag !== 'steel plate'
          ? (fc.coverPower * (1 - BALLISTICS.minLeft)) / sCost : 0);
      return [cal, { stdMaxM: maxStdM, realMaxM: maxRealM }];
    }));
    return { tag, factor: rFactor, perCal };
  });
}

export function penetrationCasesCompare() {
  const cals = calibres();
  return MAP_COVER_CASES.map((mc) => ({
    name: mc.name,
    thickness: mc.thickness,
    stdTag: coverTag(boxFromCase(mc), mc.surface),
    realTag: realCoverTag(boxFromCase(mc), mc.surface),
    byCalibre: Object.fromEntries(cals.map((cal) => [cal, {
      standard: standardPenetration(cal, mc),
      realistic: realisticPenetration(cal, mc),
    }])),
  }));
}

// --------------------------------------------------------------------------- markdown formatting
function fmtCell(r) {
  if (!r || r.far) return 'out';
  const ttk = (v) => (!Number.isFinite(v) ? '—' : v > MAX_DISPLAY_TTK ? '>' + MAX_DISPLAY_TTK : f2(v));
  const sh = (s) => (Number.isFinite(s) ? s : '—');
  return `${sh(r.shotsB)}/${sh(r.shotsH)}/${sh(r.shotsL)} (${ttk(r.ttkB)}/${ttk(r.ttkH)}/${ttk(r.ttkL)})`;
}

export function formatWeaponLethalityTable(pairRows, distances = REAL_RANGES) {
  const lines = [
    '### 1. Time to kill & shots to kill — Standard vs Realistic (100 hp)',
    '',
    'Each cell shows `Shots B/H/L (TTK B/H/L s)` with perfect aim (includes flight time + spin-up/lock + reload inside burst). For 9-pellet shotguns (`BREACHER 12`, `Benelli M4`), `Shots` is whole shells assuming all 9 pellets land.',
    '',
    '| Weapon | Preset | ' + distances.map((d) => `${d} m`).join(' | ') + ' |',
    '|---|---|' + distances.map(() => '---|').join(''),
  ];
  for (const pair of pairRows) {
    lines.push(`| ${pair.name} | Standard | ` + pair.standard.rows.map(fmtCell).join(' | ') + ' |');
    lines.push(`| ${pair.name} | Realistic | ` + pair.realistic.rows.map(fmtCell).join(' | ') + ' |');
  }
  return lines.join('\n');
}

export function formatBallisticsTable(rows, distances = REAL_RANGES) {
  const lines = [
    '### 2. Bullet flight time & drop — Standard vs Realistic',
    '',
    'Standard drop is below the launch line (`src/ballistics_flight.js`). Realistic drop is below the zeroed line of sight (`src/ballistics_real.js`, negative = still above sight line before zero).',
    '',
    '| Calibre | Preset / Zero | ' + distances.map((d) => `${d} m: drop cm / time s`).join(' | ') + ' |',
    '|---|---|' + distances.map(() => '---|').join(''),
  ];
  for (const row of rows) {
    const stdCells = row.rows.map((r) => (r.standard.t == null ? '—' : `${f1(r.standard.drop * 100)} / ${f3(r.standard.t)}`));
    const realCells = row.rows.map((r) => (r.realistic == null ? '—' : `${f1(r.realistic.drop * 100)} / ${f3(r.realistic.t)}`));
    lines.push(`| ${row.calibre} | Standard (no zero) | ` + stdCells.join(' | ') + ' |');
    lines.push(`| ${row.calibre} | Realistic (zero ${row.realistic.zero} m, +${f2(row.realistic.zeroAngleMrad)} mrad) | ` + realCells.join(' | ') + ' |');
  }
  return lines.join('\n');
}

export function formatWindDriftTable(windRows, distances = REAL_RANGES) {
  const lines = [
    '### 3. Crosswind drift by weather preset (Realistic vs Standard)',
    '',
    'Full 90° crosswind (`wind: [0, speed]` from `WIND.presets`). **Standard applies 0.0 cm wind drift on every weather preset and calibre.** Realistic values below are horizontal drift in cm.',
    '',
    '| Weather (wind m/s) | Calibre | ' + distances.map((d) => `${d} m (cm)`).join(' | ') + ' |',
    '|---|---|' + distances.map(() => '--:|').join(''),
  ];
  const weatherKeys = Object.keys(WIND.presets);
  for (const wx of weatherKeys) {
    const sp = WIND.presets[wx].speed;
    for (const calRow of windRows) {
      const entry = calRow.byWeather.find((x) => x.weather === wx);
      const cells = entry.rows.map((r) => (r.driftM == null ? '—' : f1(r.driftM * 100)));
      lines.push(`| ${wx} (${sp}) | ${calRow.calibre} | ` + cells.join(' | ') + ' |');
    }
  }
  return lines.join('\n');
}

export function formatPenetrationTables(budgetRows, caseRows) {
  const cals = calibres();
  const lines = [
    '### 4. Penetration budget & map cover materials — Standard vs Realistic',
    '',
    '#### 4a. Max pierceable single-surface thickness at muzzle (cm), Standard → Realistic',
    '',
    'Realistic budgets (mm mild steel at muzzle): ' + cals.map((c) => `${c} ${REAL_PEN.budget[c]}`).join(', ') + '.',
    '',
    '| Cover material (`REAL_PEN`) | Real factor (mm steel/mm) | ' + cals.join(' | ') + ' |',
    '|---|--:|' + cals.map(() => '---|').join(''),
  ];
  const fmtThick = (m) => (m === Infinity ? 'unbounded*' : m > 0 ? `${f1(m * 100)}` : '0');
  for (const row of budgetRows) {
    const cells = cals.map((c) => `${fmtThick(row.perCal[c].stdMaxM)} → ${fmtThick(row.perCal[c].realMaxM)}`);
    lines.push(`| ${row.tag} | ${Number.isFinite(row.factor) ? row.factor : 'Infinity'} | ` + cells.join(' | ') + ' |');
  }
  lines.push('', '\\* In Standard, `coverTag()` lacks `groundDepth`, so `>= 1 m` wood solids are still tagged `thin wood` instead of stopping; Realistic tags any `>= 1 m` solid as `ground` (stops).');
  lines.push('', '#### 4b. Map cover samples (exit energy % at muzzle, `stop` = blocked), Standard → Realistic', '');
  lines.push('| Map cover sample (m) | Tags (Std / Real) | ' + cals.join(' | ') + ' |');
  lines.push('|---|---|' + cals.map(() => '---|').join(''));
  const fmtPct = (x) => (x > 0 ? Math.round(x * 100) + '%' : 'stop');
  for (const row of caseRows) {
    const cells = cals.map((c) => `${fmtPct(row.byCalibre[c].standard.ratio)} → ${fmtPct(row.byCalibre[c].realistic.ratio)}`);
    lines.push(`| ${row.name} (${row.thickness}) | ${row.stdTag} / ${row.realTag} | ` + cells.join(' | ') + ' |');
  }
  return lines.join('\n');
}

export function realisticAuditData(distances = REAL_RANGES) {
  return {
    distances,
    rules: ['standard', 'realistic'],
    weapons: auditAllRules(distances),
    ballistics: ballisticsCompare(distances),
    windDrift: windDriftCompare(distances),
    penetrationBudget: penetrationBudgetCompare(),
    penetrationCases: penetrationCasesCompare(),
  };
}

export function realisticReport(distances = REAL_RANGES) {
  const data = realisticAuditData(distances);
  return [
    '<!-- generated by tools/balance-audit.mjs --rules=realistic -->',
    formatWeaponLethalityTable(data.weapons, distances),
    '',
    formatBallisticsTable(data.ballistics, distances),
    '',
    formatWindDriftTable(data.windDrift, distances),
    '',
    formatPenetrationTables(data.penetrationBudget, data.penetrationCases),
  ].join('\n');
}
