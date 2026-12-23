// Pure recipes for movement sounds (src/audio_bank.js): boot contacts per surface (the heel strike and the
// roll onto the sole, built from layers, see src/config_steps.js), the rattle of kit when running or
// landing, a body hitting the ground, and spent cases bouncing. Returns Float32Arrays at sample rate sr;
// rnd is a seeded generator.
import { sec, white, brown, filter, sweep, envAD, fadeOut, mix, normalize, modes, grains, removeDC, glide, peak } from './audio_dsp.js';
import { STEP_RECIPES, STEP_WATER_DEPTH, STEP_CONTACT, STEP_LEVEL, STEP_VARIANTS } from './config_steps.js';

const SURF = STEP_RECIPES;
export const STEP_SURFACES = Object.keys(SURF);
const jit = (rnd, v, k) => v * (1 + (rnd() * 2 - 1) * k);

// band-passed noise with an attack / decay envelope, added at `at`
function burst(x, sr, rnd, at, type, hz, q, attack, tau, gain) {
  if (gain <= 0) return;
  mix(x, envAD(filter(white(x.length - at, rnd), type, hz, q, sr), sr, attack, tau), gain, at);
}

// stick-slip creak of a board: a pulse train whose rate rises f0 -> f1 through a resonance at hz
function creak(sr, rnd, C) {
  const n = sec(sr, C.dur), x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (C.f0 * Math.pow(C.f1 / C.f0, i / n)) / sr;
    if (ph >= 1) { ph -= 1; x[i] = 0.6 + rnd() * 0.4; }
  }
  filter(x, 'bp', jit(rnd, C.hz, 0.15), 3, sr);
  for (let i = 0; i < n; i++) x[i] *= Math.sin(Math.PI * i / n);
  return x;
}

// the surface's own texture layers
function texture(x, sr, rnd, at, S, k, kind = 'heel') {
  const m = x.length - at;
  if (S.grit) {
    const G = S.grit;
    mix(x, filter(grains(m, sr, rnd, Math.round(G.n * Math.max(0.5, k)), G.span, 0, G.tau, 0.45), 'hp', G.hp, 0.7, sr), G.gain * k, at);
  }
  if (S.crunch) {
    const C = S.crunch, n = Math.round(C.n * Math.max(0.5, k));
    // stones / grains in a few bands, each its own random set (no two steps crunch alike)
    for (const [hz, q, g] of C.bands) mix(x, filter(grains(m, sr, rnd, Math.round(n / C.bands.length), C.span, 0, C.tau, 0.5), 'bp', jit(rnd, hz, 0.12), q, sr), C.gain * g * k, at);
    if (C.low) mix(x, filter(grains(m, sr, rnd, C.low, C.span * 0.8, 0, C.tau * 3, 0.5), 'lp', C.lowHz, 0.8, sr), C.gain * 0.9 * k, at);
  }
  if (S.rustle) {
    const R = S.rustle;
    burst(x, sr, rnd, at, 'bp', jit(rnd, R.hz, 0.15), R.q, R.attack, jit(rnd, R.tau, 0.2), R.gain * k);
    mix(x, filter(grains(m, sr, rnd, R.n, R.span, 0, 0.002, 0.6), 'hp', R.hp, 0.7, sr), R.grainGain * k, at);
  }
  if (S.modes) mix(x, modes(m, sr, S.modes.map(([f, t, a]) => [f, t, a * k]), rnd, 0.06), S.ring, at);
  if (S.rattle) burst(x, sr, rnd, at + sec(sr, 0.004 + rnd() * 0.01), 'bp', 1400 + rnd() * 600, 1.2, 0.0005, 0.03, S.rattle * k);
  if (S.creak && rnd() < S.creak.chance) mix(x, creak(sr, rnd, S.creak), S.creak.gain * k, at + sec(sr, 0.01 + rnd() * 0.03));
  if (S.splash) {
    const P = S.splash;
    const isToe = kind === 'toe', isLand = kind === 'land';
    // 1. Wet slap at contact + optional plunge cavity thud
    burst(x, sr, rnd, at, 'bp', jit(rnd, P.slapHz, 0.14), P.slapQ, 0.0015, jit(rnd, P.slapTau, 0.18), P.slapGain * k);
    burst(x, sr, rnd, at, 'hp', jit(rnd, P.edgeHz, 0.12), 0.7, 0.0008, jit(rnd, P.edgeTau, 0.2), P.edgeGain * k);
    if (P.plungeGain > 0) {
      mix(x, glide(Math.min(m, sec(sr, P.plungeTau * 5)), sr, jit(rnd, P.plungeF0, 0.1), jit(rnd, P.plungeF1, 0.1), P.plungeTau, 0, 0.002), P.plungeGain * k, at);
    }
    // 2. Spray of drops (downward swept broadband spray + high droplet splatter + Minnaert bubble chirps)
    const spLen = Math.min(m, sec(sr, P.sprayTau * 5.5));
    const sp = envAD(sweep(white(spLen, rnd), 'bp', jit(rnd, P.sprayF0, 0.12), jit(rnd, P.sprayF1, 0.12), P.sprayQ, sr), sr, 0.003, jit(rnd, P.sprayTau, 0.18));
    mix(x, sp, P.sprayGain * k * (isLand ? 1.25 : 1), at + sec(sr, 0.002));
    const gn = Math.round(P.grains * (isLand ? 1.5 : isToe ? 1.2 : 0.45) * Math.max(0.6, k));
    const gSpan = P.grainSpan * (isLand ? 1.3 : isToe ? 1.15 : 0.25);
    mix(x, filter(grains(m, sr, rnd, gn, gSpan, 0, P.grainTau, 0.55), 'hp', P.grainHz, 0.7, sr), P.grainGain * k, at + sec(sr, 0.005));
    const dn = Math.round(P.drops * (isLand ? 1.5 : isToe ? 1.25 : 0.35));
    const dSpan = isLand ? P.dropSpan * 1.2 : isToe ? P.dropSpan : 0.035;
    for (let d = 0; d < dn; d++) {
      const f0 = P.dropF0 + rnd() * (P.dropF1 - P.dropF0) * 0.55;
      const f1 = f0 * (1.45 + rnd() * 0.75);
      mix(x, glide(sec(sr, P.dropTau * 4), sr, f0, f1, P.dropTau, 0, 0.0015), P.dropGain * k, at + sec(sr, 0.008 + rnd() * dSpan));
    }
    // 3. Pull-out slosh (delayed lower wash; light on heel impact, rich on toe pull-out and heavy landings)
    const sloshK = isToe ? 1.65 : isLand ? 1.75 : 0.2;
    const slAt = at + sec(sr, P.sloshDelay * (isLand ? 0.7 : 1));
    if (slAt < x.length - 8) {
      const slLen = Math.min(x.length - slAt, sec(sr, P.sloshTau * 5.5));
      const sl = envAD(sweep(white(slLen, rnd), 'bp', jit(rnd, P.sloshF0, 0.12), jit(rnd, P.sloshF1, 0.12), P.sloshQ, sr), sr, P.sloshAttack, jit(rnd, P.sloshTau, 0.2));
      mix(x, sl, P.sloshGain * k * sloshK, slAt);
    }
  }
}

// one contact of a rubber boot sole at sample `at`: kind heel | toe | land (src/config_steps.js STEP_CONTACT)
function contact(sr, rnd, n, at, kind, S, k = 1, variant = 0) {
  const x = new Float32Array(n), m = n - at, L = STEP_CONTACT[kind];
  const p = variant > 0 ? STEP_VARIANTS[variant] : null;
  const mb = p ? p[0] : 1, mf = p ? p[1] : 1, ms = p ? p[2] : 1, mc = p ? p[3] : 1, md = p ? p[4] : 1, mt = p ? p[5] : 1;
  const [f0, f1, bt, bg] = S.body;
  mix(x, glide(Math.min(m, sec(sr, bt * 6)), sr, jit(rnd, f0, 0.1), jit(rnd, f1, 0.1), jit(rnd, bt, 0.15), 0, 0.0015), bg * L.body * k * mb, at);
  burst(x, sr, rnd, at, 'lp', S.floor[0], 0.8, 0.0015, jit(rnd, S.floor[2], 0.2), S.floor[1] * L.floor * k * 1.6 * mf);
  const [sh, sq, st, sg] = S.sole;
  burst(x, sr, rnd, at, 'bp', jit(rnd, sh, 0.15), sq, 0.001, jit(rnd, st, 0.2), sg * L.sole * k * ms);
  if (S.click) burst(x, sr, rnd, at, 'hp', S.click[0], 0.7, 0.0002, S.click[1], S.click[2] * L.click * k * mc);
  const [dh, dq, da, dt, dg] = S.drag;
  burst(x, sr, rnd, at + sec(sr, 0.003 + rnd() * 0.008), 'bp', jit(rnd, dh, 0.2), dq, da, jit(rnd, dt, 0.25), dg * L.drag * k * md);
  texture(x, sr, rnd, at, S, L.tex * k * mt, kind);
  return x;
}

// scale to an RMS over the first STEP_LEVEL.window s (loudness, not the spikiest sample, sets the level);
// the few samples of a click that would pass STEP_LEVEL.peak are rounded off (soft clip), not the whole
// buffer turned down
export function levelStep(x, sr, target) {
  const w = Math.min(x.length, sec(sr, STEP_LEVEL.window)), c = STEP_LEVEL.peak;
  let e = 0;
  for (let i = 0; i < w; i++) e += x[i] * x[i];
  const r = Math.sqrt(e / w);
  if (r > 0) { const k = target / r; for (let i = 0; i < x.length; i++) x[i] *= k; }
  const kc = c * STEP_LEVEL.knee, room = c - kc;
  if (peak(x) <= kc) return x;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > kc) x[i] = Math.sign(x[i]) * (kc + room * Math.tanh((a - kc) / room));
  }
  return x;
}

// one bank buffer: a heel strike, a toe / sole roll, or a landing (both feet a few ms apart)
function renderRecipe(sr, rnd, S, kind, variant = 0) {
  const lenK = variant > 0 && STEP_VARIANTS[variant] ? STEP_VARIANTS[variant][6] : 1;
  const n = sec(sr, S.len * lenK + (kind === 'land' ? 0.12 : 0));
  const x = contact(sr, rnd, n, 0, kind, S, 1, variant);
  if (kind === 'land') mix(x, contact(sr, rnd, n, sec(sr, 0.012 + rnd() * 0.02), 'land', S, 0.7, variant), 1);
  removeDC(x);
  return levelStep(fadeOut(x, sr, 0.05), sr, STEP_LEVEL.rms * S.level);
}

export function stepPart(sr, rnd, surface, kind, variant = 0) {
  return renderRecipe(sr, rnd, SURF[surface] || SURF.concrete, kind, variant);
}

// Depth-aware water buffers: 'film' (puddle/film overlay), 'ankle' (STEP_RECIPES.water), 'knee' (deep wading)
export function waterPart(sr, rnd, depthKind, kind, variant = 0) {
  const S = depthKind === 'ankle' ? SURF.water : (STEP_WATER_DEPTH[depthKind] || SURF.water);
  return renderRecipe(sr, rnd, S, kind, variant);
}

// a whole step in one buffer (heel, then the toe 45-75 ms later; heavy = a landing)
export function footstep(sr, rnd, surface, heavy = false) {
  if (heavy) return stepPart(sr, rnd, surface, 'land');
  const S = SURF[surface] || SURF.concrete, n = sec(sr, S.len + 0.08);
  const x = contact(sr, rnd, n, 0, 'heel', S);
  mix(x, contact(sr, rnd, n, sec(sr, 0.045 + rnd() * 0.03), 'toe', S, 0.55), 1);
  removeDC(x);
  return levelStep(fadeOut(x, sr, 0.05), sr, STEP_LEVEL.rms * S.level);
}

// footstep surface for an impact material name / collider surface tag
// Foot tags that name a step directly. Checked before the older tag shortcuts so
// asphalt, stone and tile are not collapsed to the impact material. `dirt` is
// intentionally absent: a dirt tag still follows the gravel / sand rule below.
const FOOT_NAME = {
  asphalt: 'asphalt', road: 'asphalt',
  sett: 'setts', setts: 'setts', cobble: 'setts',
  flag: 'flags', flags: 'flags', flagstone: 'flags', paving: 'flags', stone: 'flags',
  tile: 'tile', ceramic: 'tile',
  interior: 'interior', linoleum: 'interior',
  earth: 'earth', soil: 'earth',
  concrete: 'concrete', gravel: 'gravel', sand: 'sand', grass: 'grass',
  wood: 'wood', timber: 'wood', metal: 'metal', water: 'water',
  rubber: 'rubber', glass: 'glass',
};

export function stepSurface(material, tag, foot = '') {
  const named = FOOT_NAME[foot] || FOOT_NAME[tag];
  if (named && SURF[named]) return named;
  if (tag === 'sand' || tag === 'gravel' || tag === 'water' || tag === 'rubber' || tag === 'grass') return tag;
  if (material === 'dirt') return tag === 'mud' ? 'sand' : 'gravel';
  return SURF[material] ? material : 'concrete';
}

// kit rattle: strap buckles, magazines in pouches, fabric (layered on sprinting steps and landings)
export function gear(sr, rnd) {
  const n = sec(sr, 0.22), x = filter(grains(n, sr, rnd, 14, 0.12, 0, 0.0025, 0.5), 'bp', 3200, 0.8, sr);
  mix(x, modes(n, sr, [[2900 + rnd() * 600, 0.03, 0.15], [4700, 0.02, 0.1]], rnd, 0.1), 1, sec(sr, 0.01));
  mix(x, envAD(filter(white(n, rnd), 'bp', 900, 0.6, sr), sr, 0.02, 0.05), 0.4); // cloth
  return normalize(fadeOut(x, sr, 0.04), 0.7);
}

// a body hitting the ground: heavy low thud, kit clatter, the surface's response
export function bodyFall(sr, rnd, surface) {
  const n = sec(sr, 0.7), S = SURF[surface] || SURF.concrete, x = new Float32Array(n);
  mix(x, envAD(filter(brown(n, rnd), 'lp', 180, 0.8, sr), sr, 0.004, 0.07), 1);
  mix(x, glide(n, sr, 90, 45, 0.06, 0, 0.004), 0.6);
  mix(x, contact(sr, rnd, n, 0, 'land', S), 0.7);
  mix(x, contact(sr, rnd, n, sec(sr, 0.12 + rnd() * 0.06), 'heel', S, 0.8), 0.5); // arms / weapon
  mix(x, gear(sr, rnd), 0.6, sec(sr, 0.02));
  removeDC(x);
  return normalize(fadeOut(x, sr, 0.1), 0.85);
}

// a spent case landing: 2-4 bounces with shrinking gaps; brass rings on hard ground, a shotgun hull
// (plastic) and soft ground just tick. single: one landing (the effects simulate the bounces)
export function casing(sr, rnd, surface, type, single = false) {
  const n = sec(sr, single ? 0.25 : 0.6), x = new Float32Array(n), soft = surface === 'sand' || surface === 'gravel' || surface === 'water' || surface === 'grass' || surface === 'earth';
  const hull = type === 'shell', big = type === 'lapua' || type === 'r762' ? 0.8 : type === 'magnum' ? 0.9 : 1;
  let t = 0, gap = 0.06 + rnd() * 0.05, a = 1;
  const bounces = soft || single ? 1 : 2 + Math.floor(rnd() * 3);
  for (let b = 0; b < bounces; b++) {
    const at = sec(sr, t);
    if (hull || soft) mix(x, envAD(filter(white(n - at, rnd), 'bp', hull ? 1500 : 2200, 1.2, sr), sr, 0.0003, 0.006), a * 0.8, at);
    else {
      const sustain = surface === 'metal' ? 1.6 : surface === 'wood' || surface === 'rubber' ? .32 : .86;
      const f = (3900 + rnd() * 900) * big;
      mix(x, modes(n - at, sr, [[f, 0.06*sustain, 0.5], [f * 1.53, 0.05*sustain, 0.35], [f * 2.4, 0.03*sustain, 0.25], [f * 0.71, 0.04*sustain, 0.15]], rnd, 0.03), a, at);
      mix(x, envAD(filter(white(n - at, rnd), 'hp', 3000, 0.7, sr), sr, 0.0002, 0.0015), a * 0.6, at);
    }
    t += gap; gap *= 0.55 + rnd() * 0.15; a *= 0.45 + rnd() * 0.2;
  }
  removeDC(x);
  return normalize(fadeOut(x, sr, 0.08), 0.8);
}
