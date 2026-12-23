// Print the tables of the design notes from the shipped configuration (both presets), as Markdown.
//   node tools/rules-tables.mjs [lethality|flight|pen|aim|crouch|all]
import { WEAPONS, PLAYER, AI, damp } from '../src/config.js';
import { ROUNDS } from '../src/config_ballistics.js';
import { falloff } from '../src/ballistics_math.js';
import { FLIGHT_CLASSES, timeOfFlight, dropAtRange } from '../src/ballistics_flight.js';
import { resolveImpact } from '../src/penetration.js';
import { REAL_DAMAGE, REAL_FLIGHT, REAL_PEN, REAL_AIM, RULE_PRESETS } from '../src/config_rules.js';
import { realDamage, realProfile, trajectory, penetrateReal } from '../src/ballistics_real.js';
import { realSwayTarget } from '../src/aim_sway.js';
import { shotSpread } from '../src/handling.js';
import { createCrouchEase, crouchEaseStep } from '../src/crouch_view.js';
import { WIND } from '../src/config_world.js';

export const BULLETS = ['ar', 'm4a1', 'ak12', 'qbz191', 'minigun', 'mp7', 'revolver', 'shotgun', 'benelli', 'sniper', 'm82', 'qbu203'];
export const RANGES = [10, 50, 150];
const zoneMul = (d, z) => (z === 'head' ? d.head : z === 'limb' ? d.limb : 1);
export const htk = (dmg) => (dmg > 0 ? Math.ceil(PLAYER.hp / dmg - 1e-9) : Infinity);
export function hitDamage(def, zone, dist, real) {
  const d = real ? realDamage(def) : def;
  return d.dmg * zoneMul(d, zone) * falloff(d, dist);
}

function lethality() {
  const rows = ['| weapon | zone | standard 10 / 50 / 150 m | realistic 10 / 50 / 150 m |', '|---|---|---|---|'];
  for (const id of BULLETS) {
    const w = WEAPONS[id], pel = w.pellets > 1 ? ' (per pellet; ' + w.pellets + ' pellets)' : '';
    for (const z of ['head', 'body', 'limb']) {
      const cell = (real) => RANGES.map((r) => { const v = hitDamage(w, z, r, real); return htk(v) + ' (' + v.toFixed(1) + ')'; }).join(' / ');
      rows.push('| ' + w.short + pel + ' | ' + z + ' | ' + cell(false) + ' | ' + cell(true) + ' |');
    }
  }
  return rows.join('\n');
}

const FLIGHT_RANGES = [50, 100, 200, 300];
function calibres() { return [...new Set(Object.values(ROUNDS).map((r) => r.calibre))]; }
function flight() {
  const rows = ['| calibre | standard: drop below aim line (cm) / time (s) at 50, 100, 200, 300 m | realistic: drop below sight line (cm) / time (s), zero | wind drift 300 m, rain 6.5 m/s full cross (cm) |', '|---|---|---|---|'];
  for (const c of calibres()) {
    const p = ROUNDS[Object.keys(ROUNDS).find((k) => ROUNDS[k].calibre === c)], q = realProfile(c);
    const std = FLIGHT_RANGES.map((r) => { const t = timeOfFlight(r, p.muzzleVel, p.dragRate), d = dropAtRange(r, p.muzzleVel, p.dragRate, p.gravity); return t == null ? '—' : (d * 100).toFixed(1) + ' / ' + t.toFixed(3); }).join('; ');
    const real = FLIGHT_RANGES.map((r) => { const o = trajectory(q, r); return o ? (o.drop * 100).toFixed(1) + ' / ' + o.t.toFixed(3) : '—'; }).join('; ');
    const drift = trajectory(q, 300, { wind: [0, WIND.presets.rain.speed] });
    rows.push('| ' + c + ' | ' + std + ' | ' + real + ' (zero ' + q.zero + ' m, +' + (q.zeroAngle * 1000).toFixed(2) + ' mrad) | ' + (drift ? (drift.drift * 100).toFixed(1) : '—') + ' |');
  }
  return rows.join('\n');
}

export const PEN_CASES = [
  ['glass pane', 'glass', 0.02], ['plasterboard wall', 'plasterboard', 0.30], ['wood plank', 'thin wood', 0.10], ['wood crate', 'thin wood', 1.0],
  ['sheet metal', 'sheet metal', 0.10], ['car / shutter box', 'sheet metal', 0.30], ['sandbags', 'sandbag/dirt', 0.50],
  ['brick, one leaf', 'brick', 0.115], ['brick wall', 'brick', 0.24], ['concrete block', 'concrete', 0.20], ['block wall', 'concrete', 0.24],
  ['house wall', 'concrete', 0.30], ['thick concrete', 'concrete', 0.40], ['core wall', 'concrete', 0.50], ['stone wall', 'stone', 0.30], ['steel plate box', 'steel plate', 0.40],
];
const STD_MAT = { glass: 'glass', plasterboard: 'plasterboard', 'thin wood': 'thin wood', 'sheet metal': 'sheet metal', 'sandbag/dirt': 'concrete', brick: 'concrete', concrete: 'concrete', stone: 'concrete', 'steel plate': 'steel plate' };
export function stdPen(calibre, tag, thickness) {
  const m = STD_MAT[tag];
  if (m === 'concrete' || m === 'steel plate') return 0;
  return resolveImpact({ calibre, material: m, thickness, incidence: 0, energyFraction: 1, seed: 1 }, {}).exitEnergyFraction;
}
function pen() {
  const cals = calibres();
  const rows = ['| target (path m) | ' + cals.join(' | ') + ' |', '|---|' + cals.map(() => '---|').join('')];
  for (const [name, tag, t] of PEN_CASES) {
    const cell = (c) => {
      const s = stdPen(c, tag, t), r = penetrateReal(c, tag, t, 1);
      const f = (v) => (v > 0 ? Math.round(v * 100) + '%' : 'stop');
      return f(s) + ' → ' + f(r.ratio);
    };
    rows.push('| ' + name + ' (' + t + ') | ' + cals.map(cell).join(' | ') + ' |');
  }
  rows.push('', 'budget (mm steel equivalent at the muzzle): ' + cals.map((c) => c + ' ' + REAL_PEN.budget[c]).join(', '));
  return rows.join('\n');
}

export const STANCES = [
  ['hip, standing still', { ads: 0, speed: 0, crouched: false, grounded: true }],
  ['hip, crouched still', { ads: 0, speed: 0, crouched: true, grounded: true }],
  ['hip, walking 5 m/s', { ads: 0, speed: 5, crouched: false, grounded: true }],
  ['hip, airborne', { ads: 0, speed: 5, crouched: false, grounded: false }],
  ['aimed (reflex), standing still', { ads: 1, speed: 0, crouched: false, grounded: true }],
  ['aimed, crouched still', { ads: 1, speed: 0, crouched: true, grounded: true }],
  ['aimed, walking 2.9 m/s', { ads: 1, speed: 2.9, crouched: false, grounded: true }],
];
// standard: a uniform disc of half-angle s; realistic: the figure-eight x = A sin(p), y = bob A sin(2p + phase)
export function stdCone(o) {
  const st = { def: WEAPONS.ar, bloom: 0 };
  return shotSpread(st, { ads: o.ads, speed: o.speed, stance: o.crouched ? 'crouch' : 'stand', grounded: o.grounded, sinceLastShot: 9 }, false, 0, 1);
}
export function realAmp(o) { return realSwayTarget(REAL_AIM, { ads: o.ads, scoped: false, crouched: o.crouched, speed: o.speed, airborne: !o.grounded, stamina: 1 }, 0); }
export function hitShare(dist, half, sample) {
  let n = 0, k = 0;
  for (let i = 0; i < 4000; i++) { const [x] = sample(i / 4000); n++; if (Math.abs(Math.tan(x) * dist) <= half) k++; }
  return k / n;
}
const discSample = (s) => (u) => { const a = u * 2 * Math.PI * 37.0001, r = Math.sqrt((u * 7919) % 1) * s; return [r * Math.cos(a)]; };
const eightSample = (A) => (u) => [A * Math.sin(2 * Math.PI * u)];
function aim() {
  const rows = ['| carbine, rested | standard cone half-angle (deg): RMS / max radial error (mrad) | realistic sway amplitude A (mrad): RMS / max radial (mrad) | torso (0.45 m) hit share at 10 / 40 m, standard → realistic |', '|---|---|---|---|'];
  const bob = REAL_AIM.bob;
  const eightMax = (A) => { let m = 0; for (let i = 0; i < 3600; i++) { const p = i / 3600 * 2 * Math.PI; m = Math.max(m, Math.hypot(A * Math.sin(p), bob * A * Math.sin(2 * p + REAL_AIM.phase))); } return m; };
  for (const [name, o] of STANCES) {
    const s = stdCone(o), sm = s * Math.PI / 180 * 1000, A = realAmp(o);
    const share = (d) => (hitShare(d, 0.225, discSample(s * Math.PI / 180)) * 100).toFixed(0) + '% → ' + (hitShare(d, 0.225, eightSample(A / 1000)) * 100).toFixed(0) + '%';
    rows.push('| ' + name + ' | ' + s.toFixed(2) + '°: ' + (sm / Math.SQRT2).toFixed(1) + ' / ' + sm.toFixed(1) + ' | ' + A.toFixed(1) + ': ' + (A * Math.sqrt(0.5 + bob * bob / 2)).toFixed(1) + ' / ' + eightMax(A).toFixed(1) + ' | ' + share(10) + ' at 10 m; ' + share(40) + ' at 40 m |');
  }
  return rows.join('\n');
}

// crouch / stand against a 1.2 m wall: when the eye passes the wall top, when the head volume's top does
export const WALL = 1.2;
export function crouchTimeline(down, mode) {
  const dt = 1 / 600, e = createCrouchEase(down ? 0 : 1), target = down ? 1 : 0;
  let crouchT = down ? 0 : 1, aiT = crouchT, t = 0, eyeAt = null, headAt = null;
  const eyeOf = (f) => PLAYER.eye + (PLAYER.crouchEye - PLAYER.eye) * f;
  for (let i = 0; i < 2400; i++) {
    t += dt;
    const ease = crouchEaseStep(e, target, dt);
    crouchT = damp(crouchT, target, 14, dt); aiT = damp(aiT, target, AI.crouchRate, dt);
    const eye = eyeOf(ease);
    const top = mode === 'real' ? PLAYER.height + (PLAYER.crouchHeight - PLAYER.height) * ease
      : mode === 'local' ? (down ? PLAYER.crouchHeight : PLAYER.height) // the collider height switches at once
        : PLAYER.height + (PLAYER.crouchHeight - PLAYER.height) * aiT; // a puppet's pose: the AI's damped crouch
    if (eyeAt === null && (down ? eye < WALL : eye > WALL)) eyeAt = t;
    if (headAt === null && (down ? top < WALL : top > WALL)) headAt = t;
  }
  return { eyeAt, headAt, window: headAt - eyeAt };
}
function crouch() {
  const rows = ['| move (1.2 m wall) | eye passes the wall top (s) | head volume passes it (s) | head minus eye (s) |', '|---|---|---|---|'];
  for (const [name, mode] of [['standard, own hit box (collider)', 'local'], ['standard, as others see you (AI crouch curve)', 'puppet'], ['realistic (eye curve everywhere)', 'real']]) {
    for (const down of [true, false]) {
      const r = crouchTimeline(down, mode);
      const at = (v) => (v <= 1 / 600 + 1e-9 ? '0 (instant)' : v.toFixed(3));
      rows.push('| ' + (down ? 'crouch' : 'stand') + ', ' + name + ' | ' + at(r.eyeAt) + ' | ' + at(r.headAt) + ' | ' + (r.headAt - r.eyeAt >= 0 ? '+' : '') + (r.headAt - r.eyeAt).toFixed(3) + ' |');
    }
  }
  return rows.join('\n');
}

const parts = { lethality, flight, pen, aim, crouch };
if (import.meta.url === 'file://' + process.argv[1]) {
  const which = process.argv[2] || 'all';
  for (const k of Object.keys(parts)) if (which === 'all' || which === k) process.stdout.write('### ' + k + '\n\n' + parts[k]() + '\n\n');
  process.stdout.write('respawn: standard ' + 4 * RULE_PRESETS.standard.respawnMul + ' s, realistic ' + (4 * RULE_PRESETS.realistic.respawnMul).toFixed(1) + ' s\n');
  void REAL_DAMAGE; void REAL_FLIGHT; void FLIGHT_CLASSES;
}
