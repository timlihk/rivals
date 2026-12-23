// Weapon balance audit: every number this prints is computed from src/config.js (+ config_ballistics,
// config_service, config_heavy, config_special, config_specials), the optics table in src/aim_optics.js and
// the recoil pattern in src/recoil.js. Nothing here changes the game; it only measures it.
//
//   node tools/balance-audit.mjs                  print the markdown tables
//   node tools/balance-audit.mjs --rules=realistic  Standard vs Realistic TTK, flight, wind & penetration
//   node tools/balance-audit.mjs --json           machine-readable rows
//   node tools/balance-audit.mjs --check          exit 1 if the design notes does not contain the tables
//
// ------------------------------------------------------------------------------------------------ the model
// Perfect accuracy: every pellet hits the torso. Time-to-kill (TTK) runs from the trigger pull that starts the
// fight to the shot that removes the last hit point, so it includes bullet flight and every reload fired
// inside the burst, but not the sight coming up (that is the ADS column). Barrel spin-up and the homing pod's
// lock-on are added to both, because neither weapon can fire before they finish. A one-round weapon (crossbow,
// rocket) reloads between shots and its reload overlaps the fire interval, the same convention as
// tools/service-balance.mjs and the design notes.
//
// Average player: a 2-D Gaussian aim error around the chest, convolved with the weapon's own aimed spread and
// sampled against the torso and head rectangles taken from the soldier hit boxes in src/soldier_config.js
// (HIT_BOXES: torso 0.34-0.40 m wide, head 0.24 x 0.255 m). At distance d the error is sigmaLin = tan(sigma)*d,
// with sigma = sqrt((sigmaAim * magRef / mag)^2 + (spreadAds / 2)^2) degrees:
//   - sigmaAim is the one free number per skill tier. It is fitted by bisection so that the modelled KR-7
//     CARBINE hit rate at MODEL.anchorRange reproduces the measured touch benchmark, so the model inherits the
//     benchmark instead of inventing a number.
//   - a cone's uniform disc of radius R has a per-axis standard deviation of R / 2, so the aimed spread enters
//     as half its half-angle.
//   - mag: the aim error is a hand error, and player.js scales look sensitivity with magnification
//     (sensitivityScale, focal-length matched). The same finger movement therefore moves the same screen
//     distance and a smaller world angle, so the world-space error of a 4x sight is a quarter of a 1x sight's.
//     That is why the sight table changes a weapon's practical accuracy here.
// Hit rates therefore change with range, spread and sight. They do not model leading a moving target,
// flinch, suppression or the aim assist a preset adds. The benchmark already contains that assist, so every
// tier inherits it; the assist itself stops at MOBILE.assist.range (42 m) in src/config_touch.js, which is
// what makes the 60 m and 100 m rows optimistic for a touchscreen player.
//
// Area weapons are not sampled against a hit box: a rocket or a 40 mm round is placed by the aim error and
// hurts everything inside its blast radius, so its hit chance is the share of that error that falls inside the
// radius and its damage is the blast's own linear falloff averaged over that share. The arc caster and the
// flamethrower are cones that engulf a man-sized target inside their range, so they are treated as certain
// hits, which is what they are in play.
//
// Both aim points are modelled: chest centre (the body columns) and 0.39 m higher (the head columns), so
// "aim at the head" shows its own TTK instead of being assumed to be a good idea.
//
// Expected shots-to-kill = hp / (damage landed per trigger pull at that accuracy), so the shotgun's nine
// pellets and a 10% hit rate become one fractional number instead of a ceil() that overstates it.
//
// Damage is 100 hp with no armour: src/ has no armour variable at all, so armour is not a variable here.
// Bots deal 0.45 / 0.8 / 0.9 x damage (DIFFICULTY.dmgMul in src/config.js), so a bot's TTK against the player is
// longer than the player's TTK against a bot.

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { WEAPONS, PLAYER, AIM } from '../src/config.js';
import { falloff, flightTime } from '../src/ballistics_math.js';
import { patternKick } from '../src/recoil.js';
import { OPTICS, adsTimeMul, adsMoveMul } from '../src/aim_optics.js';
import { WEAPON_OPTICS } from '../src/aim_controls.js';
import { GRAPPLE, DRONE, SHRINK } from '../src/config_specials.js';
import { LOCK } from '../src/config_special.js';
import { isArmed, impactDamage } from '../src/ballistics_arm.js';
import { reachOf, readyTime, reloadInside, reloadCost, realisticAuditData, realisticReport } from './balance-audit-real.mjs';
export { reachOf, readyTime, reloadInside };

// --------------------------------------------------------------------------------------------- the model
export const MODEL = {
  distances: [5, 15, 30, 60, 100],
  anchorRange: 10.9,          // m: mean engagement range of the touch benchmark
  anchorWeapon: 'ar',         // the benchmark kit was the KR-7 CARBINE
  anchorFile: 'preview/touchmerge/balance.json',
  // Hit rate at 10.9 m, standard preset, auto fire on, medium assist, strafing opponent. Used only when the
  // benchmark file is absent; the file wins when it is there.
  anchorFallback: { novice: 0.146, intermediate: 0.198, expert: 0.500 },
  skills: ['novice', 'intermediate', 'expert'],
  averageSkill: 'intermediate',
  torso: { halfW: 0.20, bottom: -0.29, top: 0.26 },   // m around the aim point (chest centre)
  head: { halfW: 0.12, bottom: 0.26, top: 0.52 },
  headAimY: 0.39,             // m above the chest centre: where the head box sits, for the head-aim model
  adsSpread: true,            // the player is aiming, so spreadAds is the cone and not spreadHip
  recoilWindow: 1.0,          // s of continuous fire over which the climb is summed
  fastTtk: 0.30,              // s: a fight this short leaves no time to answer
  slowTtk: 2.50,              // s: a fight this long drags
  classSpreadMax: 0.30,       // fastest vs slowest TTK inside one class, share above which the class is split
  opportunity: 2.5,           // sensitivity check: share of the benchmark's shots that had a target on screen
  sensitivityWeapons: ['ar', 'qbz191', 'mp7', 'sniper', 'm82', 'crossbow', 'benelli', 'minigun'],
  displayCap: 10,             // s: TTK above this prints as ">10" (the number stops meaning anything)
  fightBand: 30,              // m: dominance and class spread are judged inside this range
  reactionHuman: 0.25,        // s: see, decide, move the thumb
};

// Functional classes, for the "is anything dominated inside its class" test. WEAPONS[id].cls is one label per
// weapon, so the audit groups weapons that do the same job by hand. This is the audit's grouping, not the menu.
export const CLASSES = {
  'Assault rifle': ['ar', 'm4a1', 'ak12', 'qbz191'],
  'SMG': ['mp7'],
  'Shotgun': ['shotgun', 'benelli'],
  'Sniper': ['sniper', 'm82', 'railgun'],
  'Precision exotic': ['crossbow', 'plasma', 'disc'],
  'Machine gun': ['minigun'],
  'Launcher': ['bazooka', 'gl', 'homing'],
  'Area / energy': ['flamer', 'tesla', 'freeze'],
  'Sidearm': ['revolver', 'knife'],
  'Trap': ['sticky'],
  'Utility (no direct damage)': ['grapple', 'drone', 'shrink'],
};
const CLASS_OF = Object.fromEntries(Object.entries(CLASSES).flatMap(([c, ids]) => ids.map((id) => [id, c])));
// Rows with no honest TTK: they do not kill with damage, or the kill needs a device placed in advance.
const NO_TTK = new Set(['grapple', 'drone', 'shrink', 'sticky']);

// ------------------------------------------------------------------------------------------------ helpers
const DEG = Math.PI / 180;
const f1 = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—');
const f2 = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');
const pct = (x) => (Number.isFinite(x) ? (x < 0.02 ? '<2%' : (x * 100).toFixed(0) + '%') : '—');
const shotsCell = (x) => (!Number.isFinite(x) ? '—' : x > 999 ? '>999' : x.toFixed(1));
const ttkCell = (t) => (!Number.isFinite(t) ? '—' : t > MODEL.displayCap ? '>' + MODEL.displayCap : t.toFixed(2));

// P(|X| <= a) for X ~ N(0, s^2); erf via Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7).
function erf(x) {
  const s = x < 0 ? -1 : 1, z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return s * y;
}
const pAxis = (half, sigma) => (sigma <= 0 ? 1 : erf(half / (sigma * Math.SQRT2)));
const pBand = (lo, hi, sigma) => (sigma <= 0 ? 1 : (erf(hi / (sigma * Math.SQRT2)) - erf(lo / (sigma * Math.SQRT2))) / 2);

// Share of a 2-D Gaussian that lands inside a radius r, and the mean of the blast's linear falloff over it.
function blastShare(reach, sigma) {
  if (!(reach > 0)) return { p: 0, factor: 0 };
  if (!(sigma > 0)) return { p: 1, factor: 1 };
  const N = 240, rMax = reach;
  let mass = 0, keep = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N * rMax;
    const w = (u / (sigma * sigma)) * Math.exp(-(u * u) / (2 * sigma * sigma)); // radial density
    mass += w;
    keep += w * (1 - u / reach);
  }
  const outside = Math.exp(-(reach * reach) / (2 * sigma * sigma));
  return { p: 1 - outside, factor: mass > 0 ? keep / mass : 0 };
}

// Hit probabilities for one pellet aimed at the chest centre, distance d, aim error sigmaDeg (deg).
export function hitProfile(spreadDeg, d, sigmaDeg, extraR = 0, aimY = 0) {
  const sigma = Math.sqrt(sigmaDeg * sigmaDeg + (spreadDeg / 2) ** 2);
  const lin = Math.tan(sigma * DEG) * d;
  const T = MODEL.torso, H = MODEL.head;
  // extraR grows the target by a projectile's own radius; the two boxes stay disjoint so nothing counts twice
  const tLo = T.bottom - aimY - extraR, tHi = T.top - aimY + extraR;
  const torso = pAxis(T.halfW + extraR, lin) * pBand(tLo, tHi, lin);
  const head = pAxis(H.halfW + extraR, lin) * pBand(tHi, H.top - aimY + extraR, lin);
  return { torso, head, any: Math.min(1, torso + head), sigma, lin };
}

const spreadOf = (w) => (MODEL.adsSpread ? w.spreadAds : w.spreadHip) || 0;
const sightOf = (id) => OPTICS.sights[WEAPON_OPTICS[id]] || OPTICS.sights.iron;
// The sight's base adsTime is its 1x time; a magnified step is slower to bring up (OPTICS.zoom.ads).
export const adsTimeOf = (w) => (w.noAds ? 0 : (w.adsTime ?? sightOf(w.id).adsTime) * adsTimeMul(magOf(w)));
// Aimed magnification at the default zoom step: what the sight a player who never presses +/- gives them.
export const magOf = (w) => (w.noAds ? w.adsZoom ?? 1 : sightOf(w.id).mags[0]);

// Time for the round to cross d metres, s. Bullets use their drag profile; simple projectiles are flat.
export function flightTimeOf(w, d) {
  if (w.melee || w.arc || w.flame || w.beam) return 0;
  if (w.muzzleVel) return flightTime(d, w.muzzleVel, w.drag ?? 0);
  if (w.projectile) return d / w.speed;
  return 0;
}

// A rocket inside its arming distance (src/ballistics_arm.js) does not go off: it only hits what it touches,
// so its damage per shot there is the impact damage and there is no blast to spread it.
const unarmedAt = (w, d) => !isArmed(d, w);
const shotDamage = (w, d) => (unarmedAt(w, d) ? impactDamage(w) : w.dmg);

// reachOf, readyTime, reloadInside, reloadCost are imported and re-exported from ./balance-audit-real.mjs.

// Degrees of view the shooter must pull down per second of continuous aimed fire.
export function recoilEffort(w) {
  const pat = w.recoil;
  if (!pat || !(w.interval > 0)) return { pitch: 0, yaw: 0, shots: 0, seconds: 0 };
  const mag = w.mag > 1 ? w.mag : Math.ceil(MODEL.recoilWindow / w.interval);
  const n = Math.max(1, Math.min(mag, Math.ceil(MODEL.recoilWindow / w.interval)));
  const shot = { pitch: 0, yaw: 0 };
  let pitch = 0, yaw = 0;
  for (let i = 0; i < n; i++) {
    patternKick(pat, i, shot);
    pitch += shot.pitch * AIM.recoilAds;
    yaw += Math.abs(shot.yaw) * AIM.recoilAds;
  }
  return { pitch, yaw, shots: n, seconds: n * w.interval };
}

// Metres per second on the ground: the weapon's own moveMul, the minigun's spin while its barrels turn, and
// the walk penalty of a magnified sight once aimed (src/config.js, src/player.js).
export function moveSpeedOf(w) {
  const mul = w.moveMul ?? 1;
  const spinning = mul * (w.spinMoveMul ?? 1);
  return {
    hip: PLAYER.walk * mul,
    ads: PLAYER.ads * mul * adsMoveMul(magOf(w), 1),
    spinning: PLAYER.walk * spinning,
    mul, spinMul: spinning,
  };
}

// ---------------------------------------------------------------------------------- the accuracy anchor
function readAnchorFromBenchmark() {
  const url = new URL('../' + MODEL.anchorFile, import.meta.url);
  if (!fs.existsSync(url)) return null;
  const groups = JSON.parse(fs.readFileSync(url, 'utf8'));
  const out = {};
  for (const g of groups) {
    if (g.preset !== 'standard' || g.auto !== true || g.strength !== 'medium') continue;
    if (g.opponent !== 'strafe' || !g.results?.length) continue;
    if (!g.results.every((r) => r.kit === MODEL.anchorWeapon)) continue;
    const shots = g.results.reduce((a, r) => a + r.shots, 0);
    const hits = g.results.reduce((a, r) => a + r.hits, 0);
    if (shots > 0) out[g.skill] = hits / shots;
  }
  return Object.keys(out).length ? out : null;
}

export function accuracyModel() {
  const fromFile = readAnchorFromBenchmark();
  const anchor = fromFile || MODEL.anchorFallback;
  const w = WEAPONS[MODEL.anchorWeapon];
  const table = {};
  for (const skill of MODEL.skills) {
    const target = anchor[skill] ?? anchor[MODEL.averageSkill] ?? 0.2;
    let lo = 0.02, hi = 30;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (hitProfile(spreadOf(w), MODEL.anchorRange, mid).any > target) lo = mid; else hi = mid;
    }
    table[skill] = { p: target, sigma: (lo + hi) / 2 };
  }
  return { source: fromFile ? MODEL.anchorFile : 'MODEL.anchorFallback', anchor, table, refMag: magOf(w) };
}

const SKILLS = accuracyModel();

// -------------------------------------------------------------------------------------------- the numbers
// What one trigger pull is worth at distance d for one skill tier.
export function landed(w, d, skill, sigmaOverride, head = false) {
  const fall = falloff(w, d), shot = shotDamage(w, d);
  const dmgBody = shot * fall, dmgHead = shot * (w.head ?? 1) * fall;
  const pellets = w.pellets ?? 1;
  if (w.arc || w.flame) return { p: 1, pHead: 0, dmg: pellets * dmgBody, fall };   // the cone covers the man
  if (w.melee) return { p: 1, pHead: 0, dmg: pellets * dmgBody, fall };
  const base = sigmaOverride ? sigmaOverride[skill] : SKILLS.table[skill].sigma;
  const sigmaDeg = base * (SKILLS.refMag / magOf(w));
  const lin = Math.tan(sigmaDeg * DEG) * d;
  if (w.projectile && w.radius && !unarmedAt(w, d)) {  // a blast does not need to touch the torso
    const b = blastShare(w.radius, lin);
    return { p: b.p, pHead: 0, dmg: pellets * dmgBody * b.factor, fall, blast: true };
  }
  const h = hitProfile(spreadOf(w), d, sigmaDeg, w.hitRadius ?? 0, head ? MODEL.headAimY : 0);
  return { p: h.any, pHead: h.head / (h.any || 1), dmg: pellets * (h.torso * dmgBody + h.head * dmgHead), fall };
}

export function auditWeapon(w, distances = MODEL.distances, sigmaOverride) {
  const reach = reachOf(w);
  const recoil = recoilEffort(w);
  const speed = moveSpeedOf(w);
  const rows = distances.map((d) => {
    const far = d > reach;
    if (far) return { d, far };
    const flight = flightTimeOf(w, d);
    const fall = falloff(w, d), shot = shotDamage(w, d);
    const dmgBody = shot * fall, dmgHead = shot * (w.head ?? 1) * fall;

    // (a) perfect accuracy: every pellet lands on the torso, the head is aimed at deliberately
    const perShot = shot * (w.pellets ?? 1) * fall;
    const shotsB = perShot > 0 ? Math.ceil(PLAYER.hp / perShot) : Infinity;
    const perHead = dmgHead * (w.pellets ?? 1);
    const shotsH = perHead > 0 ? Math.ceil(PLAYER.hp / perHead) : Infinity;
    const fireTime = (shots) => (Number.isFinite(shots) && shots > 0 ? (shots - 1) * w.interval + reloadInside(w, shots) : Infinity);
    const ready = readyTime(w);
    const perfect = {
      shotsB, shotsH, ttkB: flight + ready + fireTime(shotsB), ttkH: flight + ready + fireTime(shotsH),
      windowB: fireTime(shotsB), dpsB: w.interval > 0 ? perShot / w.interval : 0,
    };

    // (b) the modelled average player, one aim error per skill tier
    const avg = {};
    for (const skill of MODEL.skills) {
      const L = landed(w, d, skill, sigmaOverride);
      const eshots = L.dmg > 0 ? PLAYER.hp / L.dmg : Infinity;
      const pulls = Number.isFinite(eshots) ? Math.max(0, Math.ceil(eshots) - 1) : 0;
      const window = Number.isFinite(eshots) ? pulls * w.interval + reloadInside(w, Math.ceil(eshots)) : Infinity;
      const spin = ready;
      const Lh = landed(w, d, skill, sigmaOverride, true);
      const eHead = Lh.dmg > 0 ? PLAYER.hp / Lh.dmg : Infinity;
      const ttkHead = Number.isFinite(eHead)
        ? flight + spin + Math.max(0, Math.ceil(eHead) - 1) * w.interval + reloadInside(w, Math.ceil(eHead))
        : Infinity;
      const amort = w.mag > 1 && reloadCost(w) > 0
        ? (w.shellReload ? Math.max(0, eshots - w.mag) * w.reload : eshots * (reloadCost(w) / w.mag))
        : 0;
      avg[skill] = {
        p: L.p, pHead: L.pHead ?? 0, eshots, window,
        ttk: Number.isFinite(eshots) ? flight + spin + window : Infinity, ttkHead,
        dps: w.interval > 0 ? L.dmg / w.interval : 0,
        magKills: w.mag > 0 ? (w.mag * L.dmg) / PLAYER.hp : 0,
        cycle: Number.isFinite(eshots) ? eshots * w.interval + amort : Infinity,
        load: Number.isFinite(eshots) ? eshots <= (w.mag || 1) + (w.reserve ?? 0) : false,
      };
    }
    return { d, far, flight, fall, dmgBody, dmgHead, perfect, avg };
  });
  return {
    id: w.id, name: w.name, cls: w.cls, group: CLASS_OF[w.id] ?? w.cls, noTtk: NO_TTK.has(w.id),
    dmg: w.dmg, pellets: w.pellets ?? 1, head: w.head ?? 1, limb: w.limb ?? 1, interval: w.interval,
    mag: w.mag, reload: w.reload, reloadEmpty: w.reloadEmpty, reloadCost: reloadCost(w),
    ads: adsTimeOf(w), zoom: magOf(w), spinUp: w.spinUp ?? 0, sway: w.sway ?? 0,
    recoilPitch: recoil.pitch, recoilYaw: recoil.yaw, recoilShots: recoil.shots,
    speed, shotsPerSecond: w.interval > 0 ? 1 / w.interval : 0, reach, rows,
  };
}

export const weapons = () => Object.values(WEAPONS).map((w) => auditWeapon(w));

// -------------------------------------------------------------------------------- dominance and outliers
const SLACK = 1.05;   // 5% is inside noise; wider than this and the weapon really is worse

// A dominates B when, inside the fight band, it is no slower to kill at any distance both can reach - with
// perfect aim and with the average player - needs no more aim correction, comes up no slower and moves no
// slower, and is faster at something. Both metrics must hold: a weapon that wins only on the firing range and
// loses on accuracy is a trade, not a domination.
export function dominance(rows) {
  const out = [];
  const usable = rows.filter((r) => !r.noTtk);
  for (const a of usable) {
    for (const b of usable) {
      if (a.id === b.id || a.group !== b.group) continue;
      let faster = false, ok = true, cmp = 0;
      for (let i = 0; i < MODEL.distances.length; i++) {
        const d = MODEL.distances[i];
        if (d > MODEL.fightBand) break;
        const x = a.rows[i].avg?.[MODEL.averageSkill]?.ttk, y = b.rows[i].avg?.[MODEL.averageSkill]?.ttk;
        const xp = a.rows[i].perfect?.ttkB, yp = b.rows[i].perfect?.ttkB;
        if (!Number.isFinite(y) || !Number.isFinite(yp)) { if (Number.isFinite(x) && Number.isFinite(xp)) faster = true; continue; }
        if (!Number.isFinite(x) || !Number.isFinite(xp)) { ok = false; break; }
        if (x > y * SLACK || xp > yp * SLACK) { ok = false; break; }
        if (x < y / SLACK || xp < yp / SLACK) faster = true;
        cmp++;
      }
      if (!ok || cmp === 0 || !faster) continue;
      if (a.recoilPitch > b.recoilPitch * 1.5 || a.ads > b.ads * 1.5 || a.speed.hip < b.speed.hip * 0.9) continue;
      out.push({ a: a.id, b: b.id, group: a.group });
    }
  }
  return out;
}

// Fastest and slowest killer in each class at one range, under both accuracy models.
export function classSpread(rows, index) {
  const by = {};
  for (const r of rows) {
    if (r.noTtk) continue;
    const cell = r.rows[index];
    if (!cell.avg) continue;
    const a = cell.avg[MODEL.averageSkill]?.ttk, p = cell.perfect?.ttkB;
    if (!Number.isFinite(a) || !Number.isFinite(p)) continue;
    (by[r.group] ||= []).push({ id: r.id, avg: a, perfect: p });
  }
  return Object.entries(by).filter(([, list]) => list.length > 1).map(([group, list]) => {
    const pick = (key) => {
      const sort = [...list].sort((x, y) => x[key] - y[key]);
      const fast = sort[0], slow = sort[sort.length - 1];
      return { fast: fast.id, slow: slow.id, fastTtk: fast[key], slowTtk: slow[key], spread: slow[key] / fast[key] - 1 };
    };
    return { group, avg: pick('avg'), perfect: pick('perfect') };
  });
}

// How many weapons of each kind can kill at all at a range: the answer to "is anything good here?".
export function rangeSummary(rows) {
  const usable = rows.filter((r) => !r.noTtk);
  return MODEL.distances.map((d, i) => {
    const cells = usable
      .map((r) => ({ id: r.id, ttk: r.rows[i].avg?.[MODEL.averageSkill]?.ttk }))
      .filter((c) => Number.isFinite(c.ttk));
    cells.sort((a, b) => a.ttk - b.ttk);
    return {
      d,
      best: cells[0] ?? null,
      under1: cells.filter((c) => c.ttk <= 1).length,
      under25: cells.filter((c) => c.ttk <= MODEL.slowTtk).length,
      canReach: cells.length,
      total: usable.length,
    };
  });
}

export function findings(rows) {
  const out = { oneShot: [], fast: [], slow: [], dominated: dominance(rows), spreads: [], summary: rangeSummary(rows) };
  for (const r of rows.filter((x) => !x.noTtk)) {
    for (const cell of r.rows) {
      if (cell.far || !cell.perfect) continue;
      const a = cell.avg?.[MODEL.averageSkill];
      for (const [label, ttk] of [['perfect', cell.perfect.ttkB], ['average', a.ttk]]) {
        if (!Number.isFinite(ttk) || ttk < 0) continue;
        if (ttk < MODEL.fastTtk) out.fast.push({ id: r.id, d: cell.d, ttk, how: label });
        if (ttk > MODEL.slowTtk) out.slow.push({ id: r.id, d: cell.d, ttk, how: label });
      }
    }
    let body = 0, head = 0;
    for (const cell of r.rows) {
      if (cell.far || !cell.perfect) continue;
      if (cell.perfect.shotsB <= 1) body = Math.max(body, cell.d);
      if (cell.perfect.shotsH <= 1) head = Math.max(head, cell.d);
    }
    if (body) out.oneShot.push({ id: r.id, d: body, zone: 'body' });
    if (head) out.oneShot.push({ id: r.id, d: head, zone: 'head' });
  }
  MODEL.distances.forEach((d, i) => {
    if (d > MODEL.fightBand) return;
    out.spreads.push({ d, list: classSpread(rows, i) });
  });
  out.fast.sort((a, b) => a.ttk - b.ttk);
  out.slow.sort((a, b) => b.ttk - a.ttk);
  return out;
}

// ----------------------------------------------------------------------------------------------- proposals
// The applied changes of 2026-12-07: each entry is one edit
// that IS in src/, printed with the TTK it moved. The order is the order of the document: smallest change
// first. `node tools/balance-audit.mjs` prints this table and --check holds the document to it.
export const PROPOSALS = [
  { id: 'gl', set: { dmg: 105 }, was: { dmg: 85 }, why: 'A 40 mm round landing on a man left him alive (85 of 100 hp), so the launcher needed two rounds. A direct hit should kill.' },
  { id: 'tesla', set: { dmg: 6 }, was: { dmg: 5 }, why: 'The arc needed 20 ticks (1.9 s) to kill while the flamer needs 1.44 s, for the same auto-hit job.' },
  { id: 'freeze', set: { dmg: 15 }, was: { dmg: 12 }, why: 'The slow ray killed in 2.59 s at 5 m, past the point where a fight drags; 15 damage keeps the slow and shortens the kill.' },
  { id: 'shotgun', set: { interval: 0.78 }, was: { interval: 0.85 }, why: 'The Benelli follows up in 0.58 s and the Breacher in 0.85 s, so the class was 46% apart at 5 m for the same one-shot job.' },
  { id: 'homing', set: { interval: 0.72 }, was: { interval: 0.8 }, why: 'After a 1 s lock and a 20 m/s flight, two rockets landed 1.55 s apart; the pod was the slowest launcher by 3x.' },
  { id: 'minigun', set: { spinUp: 0.45, spreadAds: 0.9 }, was: { spinUp: 0.8, spreadAds: 1.2 }, why: '0.8 s of spin-up plus the widest aimed cone in the game made the first kill take 1.39 s at 5 m, so it lost every close fight it is built for.' },
  { id: 'crossbow', set: { reload: 1.6 }, was: { reload: 2.5 }, why: 'CHANGED from dmg 103: the body stays 95 so there is no silent one-shot body kill, and the 2.5 s reload paid for by 1.6 s instead.' },
  { id: 'sniper', set: { dmg: 102 }, was: { dmg: 90 }, why: 'A .338 body hit left 10 hp, so the bolt action needed 1.45 s while a carbine needed 0.19 s: the sniper was worse than a rifle at every range unless it was a headshot.' },
  { id: 'ak12', set: { falloffStart: 50, falloffEnd: 120, falloffMin: 0.80 }, was: { falloffStart: 35, falloffEnd: 110, falloffMin: 0.76 }, why: 'CHANGED from dmg 50 at a 0.115 s cadence (a 0.115 s kill is unanswerable): the AK-12 keeps three body hits but holds them to 50 m and beyond, as the long-reach rifle, and pays with the slowest cadence and the heaviest climb.' },
  { id: 'qbz191', set: { dmg: 32, head: 2.2 }, was: { dmg: 34, head: 3.0 }, why: 'The 3x prism made it the best rifle at every range in the model; four hits instead of three pays for the sight.' },
];

// A patched copy of a weapon definition: a shallow merge, with recoil merged one level down.
export function patched(w, set) {
  return { ...w, ...set, recoil: { ...w.recoil, ...(set.recoil || {}) } };
}

export function proposalTable(rows) {
  const alt = opportunitySigma();
  const lines = [];
  lines.push('| # | Change (applied) | 5 m average | 15 m average | 30 m average | 60 m average | 30 m perfect |');
  lines.push('|--:|---|---|---|---|---|---|');
  PROPOSALS.forEach((p, i) => {
    const w = WEAPONS[p.id];
    // the table is before -> after: `was` rebuilds the pre-change weapon, the live config is the "after"
    const before = auditWeapon(patched(w, p.was || {}), MODEL.distances);
    const after = auditWeapon(w, MODEL.distances);
    const afterAlt = auditWeapon(w, MODEL.distances, alt);
    const cell = (d) => {
      const i2 = MODEL.distances.indexOf(d);
      const b = before.rows[i2], a = after.rows[i2], aa = afterAlt.rows[i2];
      if (b.far) return 'out of reach';
      const bT = b.avg?.[MODEL.averageSkill]?.ttk, aT = a.avg?.[MODEL.averageSkill]?.ttk;
      const aA = aa.avg?.[MODEL.averageSkill]?.ttk;
      return `${ttkCell(bT)} → ${ttkCell(aT)} (${ttkCell(aA)} adj.)`;
    };
    const pIdx = MODEL.distances.indexOf(30);
    const pb = before.rows[pIdx].perfect?.ttkB, pa = after.rows[pIdx].perfect?.ttkB;
    lines.push(`| ${i + 1} | ${w.name}: ${fields(p.set)} | ${cell(5)} | ${cell(15)} | ${cell(30)} | ${cell(60)} | ${ttkCell(pb)} → ${ttkCell(pa)} |`);
  });
  return lines.join('\n');
}

const fields = (set) => Object.entries(set).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ');

export function proposalReasons() {
  return PROPOSALS.map((p, i) => `| ${i + 1} | ${WEAPONS[p.id].name} | ${fields(p.set)} | ${p.why} |`).join('\n');
}

// ------------------------------------------------------------------------------------------------- tables
export function profileTable(rows) {
  const head = '| Weapon | Group | Dmg | Pellets | Head x | Shots/s | Mag | Reload | Reload empty | ADS | Zoom | Recoil deg/s | Walk / ADS m/s | Notes | Reach |';
  const sep = '|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|---:|';
  const body = rows.map((r) => '| ' + [
    r.name, r.group, f2(r.dmg), r.pellets, f2(r.head), f2(r.shotsPerSecond), r.mag || '—',
    r.reload ? f2(r.reload) : '—', r.reloadEmpty ? f2(r.reloadEmpty) : '—', f2(r.ads), f2(r.zoom),
    f1(r.recoilPitch) + ' / ' + f1(r.recoilYaw), f2(r.speed.hip) + ' / ' + f2(r.speed.ads),
    Number.isFinite(r.spinUp) && r.spinUp ? 'spin-up ' + r.spinUp + ' s, ' + f2(r.speed.spinning) + ' m/s spinning' : '',
    Number.isFinite(r.reach) ? Math.round(r.reach) + ' m' : 'any',
  ].join(' | ') + ' |');
  return [head, sep, ...body].join('\n');
}

export function distanceTable(rows, index) {
  const d = MODEL.distances[index];
  const head = '| Weapon | Flight s | Shots B/H perfect | TTK body | TTK head | Pellet hit % | Shots avg | TTK body avg | TTK head avg | DPS avg | Kills/mag | Cycle s/kill | Answer window s |';
  const sep = '|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|';
  const body = rows.map((r) => {
    const c = r.rows[index];
    if (c.far) {
      const where = Number.isFinite(r.reach) ? Math.round(r.reach) + ' m' : '';
      return `| ${r.name} | out of reach${where ? ' (' + where + ')' : ''} | — | — | — | — | — | — | — | — | — | — | — |`;
    }
    const p = c.perfect, a = c.avg[MODEL.averageSkill];
    const shots = Number.isFinite(p.shotsH) ? p.shotsH : '—';
    const warn = a.load ? '' : ' !';
    return '| ' + [
      r.name, f2(c.flight), `${Number.isFinite(p.shotsB) ? p.shotsB : '—'}/${shots}`,
      ttkCell(p.ttkB), ttkCell(p.ttkH), pct(a.p), shotsCell(a.eshots) + warn, ttkCell(a.ttk), ttkCell(a.ttkHead),
      f1(a.dps), f1(a.magKills), ttkCell(a.cycle), f2(p.windowB),
    ].join(' | ') + ' |';
  });
  return [`#### ${d} m`, '', head, sep, ...body].join('\n');
}

export function skillTable(rows) {
  const kr = rows.find((r) => r.id === MODEL.anchorWeapon);
  const head = '| Skill | Hit rate at ' + MODEL.anchorRange + ' m (benchmark) | Fitted aim error | ' +
    MODEL.distances.map((d) => 'KR-7 TTK at ' + d + ' m').join(' | ') + ' |';
  const sep = '|---|--:|--:|' + MODEL.distances.map(() => '--:|').join('');
  const body = MODEL.skills.map((s) => '| ' + [
    s, pct(SKILLS.table[s].p), f2(SKILLS.table[s].sigma) + '°',
    ...MODEL.distances.map((d, i) => ttkCell(kr.rows[i].avg[s].ttk)),
  ].join(' | ') + ' |');
  return [head, sep, ...body].join('\n');
}

export function findingsTables(rows) {
  const fd = findings(rows);
  const name = (id) => WEAPONS[id].name;
  const lines = [];

  lines.push('#### Can anyone kill at this range? (average player)', '');
  lines.push('| Range | Fastest killer | Best TTK | Weapons under 1 s | Under 2.5 s | Can reach |', '|--:|---|--:|--:|--:|--:|');
  fd.summary.forEach((r) => lines.push(`| ${r.d} m | ${r.best ? name(r.best.id) : '—'} | ${r.best ? ttkCell(r.best.ttk) : '—'} s | ${r.under1} | ${r.under25} | ${r.canReach} of ${r.total} |`));

  lines.push('', '#### Weapons beaten by another weapon in their own class', '');
  if (!fd.dominated.length) lines.push('_None._');
  else {
    lines.push('| Weapon | Beaten by | Group |', '|---|---|---|');
    fd.dominated.forEach((d) => lines.push(`| ${name(d.b)} | ${name(d.a)} | ${d.group} |`));
  }

  lines.push('', '#### Class TTK spread (average player / perfect aim)', '');
  const wide = fd.spreads.map((s) => ({ d: s.d, list: s.list.filter((c) => c.avg.spread > MODEL.classSpreadMax) }));
  if (!wide.some((s) => s.list.length)) lines.push('_None._');
  else {
    lines.push('| Range | Group | Fastest | Slowest | Spread, average | Spread, perfect |', '|--:|---|---|---|--:|--:|');
    wide.forEach((s) => s.list.forEach((c) => lines.push(
      `| ${s.d} m | ${c.group} | ${name(c.avg.fast)} ${f2(c.avg.fastTtk)} s | ${name(c.avg.slow)} ${f2(c.avg.slowTtk)} s | +${pct(c.avg.spread)} | +${pct(c.perfect.spread)} |`)));
  }

  lines.push('', '#### One trigger pull is lethal (perfect aim, longest range where it holds)', '');
  if (!fd.oneShot.length) lines.push('_None._');
  else {
    lines.push('| Weapon | Zone | Up to |', '|---|---|--:|');
    fd.oneShot.forEach((o) => lines.push(`| ${name(o.id)} | ${o.zone} | ${o.d} m |`));
  }

  lines.push('', `#### Fights under ${MODEL.fastTtk * 1000} ms with the average player`, '');
  const fastAvg = fd.fast.filter((x) => x.how === 'average');
  if (!fastAvg.length) lines.push('_None._');
  else {
    lines.push('| Weapon | Range | TTK |', '|---|--:|--:|');
    fastAvg.forEach((x) => lines.push(`| ${name(x.id)} | ${x.d} m | ${x.ttk.toFixed(3)} s |`));
  }
  const fastPerfect = [...new Set(fd.fast.filter((x) => x.how === 'perfect').map((x) => x.id + '@' + x.d))];
  lines.push('', `With perfect aim the same ${MODEL.fastTtk * 1000} ms threshold is broken by ${fastPerfect.length} weapon/range pairs, ` +
    `the fastest being ${fd.fast.length ? name(fd.fast[0].id) + ' at ' + fd.fast[0].d + ' m (' + fd.fast[0].ttk.toFixed(3) + ' s)' : '—'}.`);

  lines.push('', `#### Fights over ${MODEL.slowTtk} s`, '');
  const slowAvg = fd.slow.filter((x) => x.how === 'average' && x.d <= MODEL.fightBand).slice(0, 30);
  const beyond = fd.slow.filter((x) => x.how === 'average' && x.d > MODEL.fightBand).length;
  if (!slowAvg.length) lines.push('_None._');
  else {
    lines.push('| Weapon | Range | TTK (average player) |', '|---|--:|--:|');
    slowAvg.forEach((x) => lines.push(`| ${name(x.id)} | ${x.d} m | ${ttkCell(x.ttk)} s |`));
  }
  lines.push('', `Beyond ${MODEL.fightBand} m a further ${beyond} weapon/range pairs exceed ${MODEL.slowTtk} s.`);
  return lines.join('\n');
}

// The measured anchor counts every shot fired in an engagement, including the ones taken before the target is
// on screen. Dividing by MODEL.opportunity raises the hit rate of the shots that had a chance and refits the
// aim error. Used only for the sensitivity table: if the game feels far easier at range than the main tables
// say, this is the assumption to blame.
export function opportunitySigma(factor = MODEL.opportunity) {
  const w = WEAPONS[MODEL.anchorWeapon];
  const out = {};
  for (const skill of MODEL.skills) {
    const target = Math.min(0.95, (SKILLS.table[skill].p) * factor);
    let lo = 0.02, hi = 30;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (hitProfile(spreadOf(w), MODEL.anchorRange, mid).any > target) lo = mid; else hi = mid;
    }
    out[skill] = (lo + hi) / 2;
  }
  return out;
}

export function sensitivityTable(rows) {
  const alt = opportunitySigma();
  const pick = rows.filter((r) => MODEL.sensitivityWeapons.includes(r.id));
  const head = '| Weapon | ' + MODEL.distances.map((d) => `TTK at ${d} m, measured anchor / opportunity-adjusted`).join(' | ') + ' |';
  const sep = '|---|' + MODEL.distances.map(() => '--:|').join('');
  const body = pick.map((r) => {
    const v = auditWeapon(WEAPONS[r.id], MODEL.distances, alt);
    const cells = MODEL.distances.map((d, i) => {
      const now = r.rows[i].avg?.[MODEL.averageSkill]?.ttk, alt2 = v.rows[i].avg?.[MODEL.averageSkill]?.ttk;
      if (r.rows[i].far) return 'out of reach';
      return ttkCell(now) + ' / ' + ttkCell(alt2);
    });
    return '| ' + [r.name, ...cells].join(' | ') + ' |';
  });
  return [head, sep, ...body].join('\n');
}

// The three blocks the document embeds. --check tests each one separately, so prose can sit between them.
export function reportBlocks() {
  const rows = weapons();
  const tables = [
    '<!-- generated by tools/balance-audit.mjs; do not edit by hand -->',
    '### Aim model', '', `Source: ${SKILLS.source}`, '', skillTable(rows), '',
    '### Sensitivity to the one assumption that matters', '',
    `Measured anchor, then the same model with the benchmark's hit rate divided by ${MODEL.opportunity} (the share`,
    'of fired shots that had a target on screen). Average player only.', '', sensitivityTable(rows), '',
    '### Weapon profiles', '', profileTable(rows),
    ...MODEL.distances.map((_, i) => '\n' + distanceTable(rows, i)),
    '', '### Findings', '', findingsTables(rows),
  ].join('\n');
  const proposals = proposalTable(rows);
  const reasons = proposalReasons();
  return { tables, proposals, reasons };
}

export function report() {
  const b = reportBlocks();
  return [b.tables, '', '### The applied changes, smallest fight first', '',
    'Every row below is in src/. Average-player TTK is shown before the change and after it, with the',
    'opportunity-adjusted model in brackets.', '', b.proposals, '',
    '| # | Weapon | Fields | Why |', '|--:|---|---|---|', b.reasons].join('\n');
}

// -------------------------------------------------------------------------------------------------- cli
const args = process.argv.slice(2);
const rulesArg = args.find((a) => a.startsWith('--rules='));
const rulesMode = rulesArg ? rulesArg.slice('--rules='.length) : 'standard';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (rulesMode === 'realistic') {
    if (args.includes('--json')) {
      process.stdout.write(JSON.stringify(realisticAuditData(), null, 1) + '\n');
    } else {
      process.stdout.write(realisticReport() + '\n');
    }
  } else if (rulesMode !== 'standard') {
    process.stderr.write(`unknown --rules=${rulesMode} (expected standard or realistic)\n`);
    process.exit(2);
  } else if (args.includes('--json')) {
    process.stdout.write(JSON.stringify({ model: { ...MODEL, skills: SKILLS }, rows: weapons() }, null, 1) + '\n');
  } else if (args.includes('--check')) {
    const url = new URL('../docs/BALANCE.md', import.meta.url);
    const text = fs.existsSync(url) ? fs.readFileSync(url, 'utf8') : '';
    const b = reportBlocks();
    const ok = text.includes(b.tables) && text.includes(b.proposals) && text.includes(b.reasons);
    process.stdout.write(ok ? 'the design notes tables match the catalogue\n'
      : 'the design notes is out of date; run node tools/balance-audit.mjs and paste the tables\n');
    if (!ok) process.exit(1);
  } else {
    process.stdout.write(report() + '\n');
  }
}
