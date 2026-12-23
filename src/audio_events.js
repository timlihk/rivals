// Game sound events built from bank buffers and placed voices (src/audio_voice.js): gunshots (layered
// per weapon, varied per shot), footsteps by surface and action, bullet cracks / whizzes, ricochets,
// impacts, spent cases and body falls. sys = AudioSys (ctx, bank, voices, world).
import { OWN_SHOT } from './config_gunfeel.js';
import { GUNS_AUDIO, SHOT_VARIANTS, STEPS, PRIORITY, PASSBY, SPACE, IMPACT_REC, TAILS, VOICE_EVOLVE } from './config_audio.js';
import { priority } from './audio_space.js';
import { tierOf } from './audio_voice.js';
import { gunLayers, shotSpace, roomSendBalance } from './audio_gun_rec.js';
import { nearMiss, duckAmbience } from './audio_mix_states.js';
import { pickStep } from './audio_step_rec.js';
import { stepSurface } from './audio_synth_steps.js';
import { STEP_BANK, STEP_FOOTING, STEP_EXTRA, STEP_WATER_PLAY } from './config_steps.js';
import { FX_N } from './audio_bank.js';
import { stepClimate, STEP_CLASS, landScale, resolveGait } from './step_climate.js';
import { colourStep } from './step_colour.js';
import { blendSpace, elevationCut, crackGain, crackVariant, passAudible } from './audio_env.js';

const P = { dist: 0, gain: 1, delay: 0, cutoff: 1e9, mech: 1, thump: 1, near: 1, send: 0, sendIn: 0, sendOut: 0, occl: 0, back: 0, srcIn: 0 };
const POS = { x: 0, y: 0, z: 0 }, FEET = { x: 0, y: 0, z: 0 };
const last = {};                                  // last variant per key, so a variant never repeats twice
const pick = (key, n, rnd) => { let i = Math.floor(rnd() * n); if (n > 1 && i === last[key]) i = (i + 1) % n; last[key] = i; return i; };
const ready = (sys) => sys.live() && !!sys.bank;
// a category gain point (src/audio_env.js); 1 on a system without the table
export const cat = (sys, name) => (sys.mod && Number.isFinite(sys.mod[name]) ? sys.mod[name] : 1);

// a voice for a sound at pos (null = the listener's own, unplaced) with its spatial record P filled
// (own sounds: pan -1..1 and a reverb send multiplier)
function voice(sys, pos, weight, gain, dur, extraDelay = 0, bus = null, pan = 0, send = 1, reach = 0, sendOutMul = null) {
  const now = sys.ctx.currentTime, tier = tierOf(weight);
  if (!bus && sys._bus) bus = sys._bus; // inside audio._toUi (the kill replay's own sounds): the UI bus
  if (!pos) {
    const near = SPACE.send.near * send;
    const sendIn = sendOutMul !== null ? send : near * SPACE.indoorSend * sys.world.indoor;
    const sendOut = sendOutMul !== null ? sendOutMul : near * (1 - 0.85 * sys.world.indoor);
    return sys.voices.open({ prio: priority(weight, gain), tier, at: now + extraDelay, dur, pos: null, pan, gain, cutoff: 0, sendIn, sendOut, bus });
  }
  let cut = P.cutoff;
  if (!sys.voices.hrtf) cut *= (1 - (1 - SPACE.behind) * P.back) * elevationCut(pos.y - sys.world.y, P.dist); // head / body shadow cues the stereo panner lacks
  POS.x = pos.x; POS.y = pos.y; POS.z = pos.z;
  const evolve = !!(sys.realistic && reach > 0 && dur >= VOICE_EVOLVE.minDur);
  return sys.voices.open({ prio: priority(weight, P.gain * gain), tier, at: now + P.delay + extraDelay, dur, pos: POS, gain: P.gain * gain, baseGain: gain, reach, evolve, cutoff: cut, sendIn: P.sendIn * send, sendOut: P.sendOut * send, bus });
}

// ------------------------------------------------------------------ gunshots
// kind: weapon id with a recipe in GUNS_AUDIO; pos: muzzle (null = the local player's own gun). Layers:
// recorded body (a pack variant when decoded, else the embedded recording), synthesised mech and sub, a
// recorded tail chosen by the shooter's space (src/audio_gun_rec.js), and far away the class's distant report.
const SP = { open: 1, urban: 0, indoor: 0, room: 0 }, SPL = { open: 1, urban: 0, indoor: 0, room: 0 };
const SP_META = { probed: false, delay: TAILS.delay, enclosure: 0, wallDist: 24 };
const RB = { inW: 0, outW: 0 };
export function shot(sys, kind, pos) {
  const G = GUNS_AUDIO[kind];
  if (!G || !ready(sys)) return false;
  const rnd = sys.rnd, B = sys.bank, own = !pos, real = !!sys.realistic;
  const L = gunLayers(sys, kind);                  // body buffer, gains, rates, jitter (scratch)
  const lvl = G.level * (1 + (rnd() * 2 - 1) * 0.08) * cat(sys, 'shots');
  if (own) {
    const W = sys.world;
    shotSpace(sys, W.x, W.y - 1.5, W.z, W.indoor, SP, real ? SP_META : null);
    const delay = real && SP_META.probed ? SP_META.delay : TAILS.delay;
    const send = L.tails(SP, 0, true, delay, OWN_SHOT.tail);
    let v;
    if (real && SP_META.probed) {
      roomSendBalance(SP, RB);
      const near = SPACE.send.near;
      const sIn = near * SPACE.indoorSend * Math.max(W.indoor * 0.35, RB.inW) * send;
      const sOut = near * RB.outW * send;
      v = voice(sys, null, PRIORITY.own, lvl, 1.2, 0, null, 0, sIn, 0, sOut);
    } else {
      v = voice(sys, null, PRIORITY.own, lvl, 1.2, 0, null, 0, send);
    }
    if (!v) return true;
    duckAmbience(sys, 1, v.at);
    sys.voices.layer(v, L.body, L.bodyGain, L.bodyRate, L.bodyAt);
    sys.voices.layer(v, B.mech(kind, pick('m' + kind, SHOT_VARIANTS, rnd)), L.mechGain, L.mechRate, L.mechAt);
    sys.voices.layer(v, B.thump(kind, pick('t' + kind, SHOT_VARIANTS, rnd)), L.subGain * OWN_SHOT.sub, L.subRate, L.subAt);
    L.playTails(v);
    return true;
  }
  sys.world.place(pos.x, pos.y, pos.z, G.reach, P);
  const near = P.near * (1 - 0.6 * P.occl), far = 1 - near;
  shotSpace(sys, pos.x, pos.y - 1.45, pos.z, P.srcIn, SP, real ? SP_META : null);
  const W = sys.world;
  blendSpace(SP, shotSpace(sys, W.x, W.y - 1.5, W.z, W.indoor, SPL), P.dist, SP); // the listener's space shapes the tail too
  const delay = real && SP_META.probed ? SP_META.delay : TAILS.delay;
  const send = L.tails(SP, P.gain, false, delay);
  if (real && SP_META.probed) {
    roomSendBalance(SP, RB);
    P.sendIn = P.send * Math.max(RB.inW * SPACE.indoorSend, 0.6 * sys.world.indoor);
    P.sendOut = P.send * RB.outW;
  }
  const v = voice(sys, pos, PRIORITY.shot, lvl, 2.6, 0, null, 0, send, G.reach);
  if (!v) return true;
  duckAmbience(sys, P.gain * lvl, v.at);
  if (near > 0.02) sys.voices.layer(v, L.body, L.bodyGain * near, L.bodyRate, L.bodyAt);
  // the distant report: the class's outdoor recording for a source in the open, the dulled near body indoors
  if (far > 0.02) {
    const outdoor = 1 - P.srcIn;
    if (outdoor > 0.05) sys.voices.layer(v, L.far, L.farGain * far * outdoor * 1.2, L.farRate);
    if (outdoor < 0.95) sys.voices.layer(v, L.body, L.bodyGain * far * (1 - outdoor), L.bodyRate * 0.97, L.bodyAt);
  }
  if (P.mech > 0.02) sys.voices.layer(v, B.mech(kind, pick('m' + kind, SHOT_VARIANTS, rnd)), P.mech * 0.7 * L.mechGain, L.mechRate, L.mechAt);
  if (P.thump > 0.02) sys.voices.layer(v, B.thump(kind, pick('t' + kind, SHOT_VARIANTS, rnd)), P.thump * 0.8 * L.subGain, L.subRate, L.subAt);
  L.playTails(v);
  return true;
}

// ------------------------------------------------------------------ footsteps
// A step is two bank contacts (src/config_steps.js): the heel strike, then the sole / toe after a gap that
// depends on the action, each variant picked so neither repeats twice running; a landing is one buffer.
// pos: feet; action: walk | sprint | crouch | land; tag: collider surface tag ('' = map ground);
// rel: 'own' | 'foe' | 'mate'; foot: 0 left / 1 right (the player's own feet: pan and per-foot offsets)
const vary = (rnd, k) => 1 + (rnd() * 2 - 1) * k;
const dbGain = (d) => Math.pow(10, d / 20);

// Weather is painted onto a copy of the dry bank buffer. A dry climate, or a
// fake bank (tests), plays the buffer as stored. place() / reach are untouched.
function coloured(sys, buf, surf, climate, stair) {
  if (!buf || !buf.getChannelData || !sys.bank || !sys.bank.wrap) return buf;
  const y = colourStep(buf.getChannelData(0), buf.sampleRate, climate, surf, stair);
  return y === buf.getChannelData(0) ? buf : sys.bank.wrap(y, buf.sampleRate);
}

export function footIndex(foot) {
  if (foot === 0 || foot === 'l' || foot === 'L') return 0;
  if (foot === 1 || foot === 'r' || foot === 'R') return 1;
  return -1;
}

export function step(sys, pos, action, material, tag, rel, pitch = 1, foot = -1, hint = null) {
  if (!ready(sys)) return;
  // A caller that already picked sprint, crouch or land keeps it. A plain walk
  // still becomes a strafe, a back-step or a first step when the hint says so,
  // so a bot at its own velocity uses the same gaits as the local player.
  const act = (hint && hint.actionOverride)
    ? hint.actionOverride
    : (action === 'walk' && hint ? resolveGait(false, false, hint) : action);
  const A0 = STEPS.action[act] || STEPS.action.walk;
  const rnd = (hint && hint.useLocalRnd && sys.localRnd) ? sys.localRnd : sys.rnd;
  const B = sys.bank, F = STEP_FOOTING, M = sys.world.map;
  const t = tag || M.ground;
  const baseSurf = stepSurface(material, (M.stepTags && M.stepTags[t]) || t, hint && hint.foot);
  let depthKind = (hint && hint.waterKind) || 'none';
  if (depthKind === 'none' && baseSurf === 'water') depthKind = 'ankle';
  const surf = (depthKind === 'ankle' || depthKind === 'knee') ? 'water' : baseSurf;
  if (sys.lastStep) {
    sys.lastStep.surf = depthKind === 'film' ? baseSurf + '+water' : surf;
    sys.lastStep.depthKind = depthKind;
    sys.lastStep.depth = (hint && hint.waterDepth) || 0;
    sys.lastStep.waterY = (hint && hint.waterY) || 0;
    sys.lastStep.action = act;
    sys.lastStep.rel = rel;
    sys.lastStep.gainMul = (hint && Number.isFinite(hint.gainMul)) ? hint.gainMul : 1;
    sys.lastStep.prominent = !(hint && hint.prominent === false);
  }
  const cls = STEP_CLASS[surf] || STEP_CLASS.concrete;
  const px = hint && hint.x != null ? hint.x : (pos ? pos.x : 0);
  const pz = hint && hint.z != null ? hint.z : (pos ? pos.z : 0);
  const shelter = hint && hint.shelter != null ? hint.shelter : (rel === 'own' ? sys.world.indoor || 0 : 0);
  const climate = stepClimate({ wet: sys.wet || 0, snow: sys.snow || 0, shelter, x: px, z: pz, puddles: cls.puddles && depthKind === 'none' ? 1 : 0 });
  const stair = !!(hint && hint.stair);
  const wp = depthKind !== 'none' ? STEP_WATER_PLAY[depthKind] : null;
  const actMul = wp ? (act === 'crouch' ? wp.crouchMul : act === 'sprint' ? wp.sprintMul : act === 'land' ? wp.landMul : 1) : 1;
  const fi = footIndex(foot);
  const side = fi === 0 ? -1 : fi === 1 ? 1 : 0;
  let rate = pitch * A0.rate * (1 + side * F.footRate) * vary(rnd, F.spreadRate);
  let g = A0.gain * dbGain(side * F.footDb / 2 + (rnd() * 2 - 1) * F.spreadDb) * cat(sys, 'steps');
  if (hint && Number.isFinite(hint.gainMul)) g *= hint.gainMul;
  if (depthKind === 'ankle' || depthKind === 'knee') {
    rate *= wp.rate * (act === 'sprint' ? wp.sprintRate : 1);
    g *= wp.gain * actMul;
  }
  if (act === 'land' && hint && hint.landSpeed) g *= landScale(hint.landSpeed);
  const voiceDur = act === 'land' || depthKind === 'knee' ? 0.9 : 0.75;
  let v;
  if (rel === 'own') {
    v = voice(sys, null, PRIORITY.step, g * STEPS.own, voiceDur, 0, null, side * F.pan, STEPS.ownSend);
  } else {
    // feet a little above the floor so the ray does not graze it
    FEET.x = pos.x; FEET.y = pos.y + 0.3; FEET.z = pos.z;
    sys.world.place(FEET.x, FEET.y, FEET.z, STEPS.reach, P);
    const k = rel === 'mate' ? SPACE.mate : STEPS.foe;
    P.cutoff = Math.min(P.cutoff, A0.lp * (rel === 'mate' ? 0.6 : 1));
    // someone else's feet join sys.steps (src/audio_mix.js): the gunfire compressor does not duck them
    v = voice(sys, FEET, rel === 'mate' ? PRIORITY.step : PRIORITY.stepFoe, g * k, voiceDur, 0, sys.steps);
  }
  if (!v) return;
  const waterBuf = (part, n, key) => (B.water ? B.water(depthKind, part, pick(key, n, rnd)) : B.step('water', part, pick(key, n, rnd)));
  const play = (part, n, key) => (depthKind === 'knee' ? waterBuf(part, n, key + 'k') : coloured(sys, B.step(surf, part, pick(key, n, rnd)), surf, climate, stair));
  // a recorded step of the surface over the synthesised one, which then steps back (wading stays synthesised)
  const rec = depthKind === 'knee' ? null : pickStep(sys, surf, act, rnd);
  const baseScale = (depthKind === 'film' ? wp.baseGain : 1) * (rec ? rec.synth : 1);
  if (rec) sys.voices.layer(v, coloured(sys, rec.buf, surf, climate, stair), rec.gain * (depthKind === 'film' ? wp.baseGain : 1), rate * rec.rate);
  const filmScale = depthKind === 'film' ? wp.splashGain * actMul : 0;
  if (act === 'land') {
    sys.voices.layer(v, play('land', STEP_BANK.land, 'l' + surf), baseScale, rate);
    if (filmScale > 0) sys.voices.layer(v, waterBuf('land', STEP_BANK.land, 'lwf'), filmScale, rate);
  } else {
    const gap = (A0.gap[0] + rnd() * (A0.gap[1] - A0.gap[0])) * (depthKind === 'knee' ? wp.gapMul : 1);
    const toeGain = A0.toe * vary(rnd, 0.15), toeRate = rate * vary(rnd, 0.02);
    sys.voices.layer(v, play('heel', STEP_BANK.heel, 'h' + surf), A0.heel * baseScale, rate);
    sys.voices.layer(v, play('toe', STEP_BANK.toe, 't' + surf), toeGain * baseScale, toeRate, gap);
    if (filmScale > 0) {
      sys.voices.layer(v, waterBuf('heel', STEP_BANK.heel, 'hwf'), A0.heel * filmScale, rate);
      sys.voices.layer(v, waterBuf('toe', STEP_BANK.toe, 'twf'), toeGain * filmScale, toeRate, gap);
    }
  }
  if (A0.gear > 0) sys.voices.layer(v, B.gear(pick('gear', FX_N, rnd)), A0.gear * 0.5, 1 + (rnd() - 0.5) * 0.1, 0.01);
  const X = STEP_EXTRA;
  if (rnd() < X.clothChance) sys.voices.layer(v, B.gear(pick('cloth', FX_N, rnd)), X.cloth, 1 + (rnd() - 0.5) * 0.08, 0.006);
  if (act === 'sprint' && rnd() < X.tickChance) sys.voices.layer(v, B.gear(pick('tick', FX_N, rnd)), X.tick, 1.35, 0.016);
}

// ------------------------------------------------------------------ bullets in the air
// a round passing the listener at miss metres, closest point pos, speed m/s. A supersonic round cracks out to
// PASSBY.crack m (peak falling with the miss, longer N-wave further out); a subsonic one only whizzes close by.
export function passby(sys, miss, pos, speed) {
  if (!ready(sys) || !passAudible(miss, speed)) return;
  const rnd = sys.rnd, B = sys.bank, pan = sys.relPan(pos) * SPACE.panWidth;
  nearMiss(sys, miss);
  const v = sys.voices.open({ prio: PRIORITY.crack, tier: tierOf(PRIORITY.crack), at: sys.ctx.currentTime, dur: 0.5, pos: null, pan, gain: 1, cutoff: 0, sendIn: 0.25 * sys.world.indoor, sendOut: 0.25 * (1 - sys.world.indoor) });
  if (!v) return;
  if (speed > PASSBY.sonic) {
    const g = crackGain(miss), near = Math.max(0, 1 - miss / PASSBY.whizMax);
    sys.voices.layer(v, B.crack(crackVariant(miss, FX_N)), g, 1 + (rnd() - 0.5) * 0.1);
    if (near > 0) sys.voices.layer(v, B.whiz(pick('wz', FX_N, rnd)), PASSBY.whizGain * 0.5 * near, 1.3);
  } else sys.voices.layer(v, B.whiz(pick('wz', FX_N, rnd)), PASSBY.whizGain, 1 + (rnd() - 0.5) * 0.2);
}

// ------------------------------------------------------------------ hits, debris, bodies
// hits, debris and bodies all sit on the `impacts` gain point
function placed(sys, pos, reach, weight, gain, dur, rays = true) {
  sys.world.place(pos.x, pos.y, pos.z, reach, P, rays);
  return voice(sys, pos, weight, gain * cat(sys, 'impacts'), dur, 0, null, 0, 1, reach);
}

export function impact(sys, material, pos, big = false) {
  if (!ready(sys)) return;
  const v = placed(sys, pos, big ? 0.9 : 0.6, PRIORITY.impact, big ? 0.9 : 0.6, 0.6);
  if (!v) return;
  // a recorded hit of the material over the synthesised one (which then steps back), when the pack has it
  const rec = recorded(sys, 'i' + material, IMPACT_REC[material]);
  sys.voices.layer(v, sys.bank.impact(material, pick('i' + material, FX_N, sys.rnd)), rec ? IMPACT_REC.synth : 1, 1 + (sys.rnd() - 0.5) * 0.15);
  if (rec) sys.voices.layer(v, rec, IMPACT_REC.gain * sys.pack.gain(recKey), 1 + (sys.rnd() - 0.5) * 0.1);
}

// a decoded pack buffer from list (no immediate repeat), or null; its key is left in recKey
let recKey = '';
export function recorded(sys, id, list) {
  if (!sys.pack || !list || !list.length) return null;
  const k = sys.picker.item(id, list, sys.rnd);
  const b = k ? sys.pack.get(k) : null;
  recKey = b ? k : '';
  return b;
}

export function ricochet(sys, pos) {
  if (!ready(sys)) return;
  const v = placed(sys, pos, 0.8, PRIORITY.impact * 2, 0.45, 0.7);
  if (!v) return;
  const rec = recorded(sys, 'ric', IMPACT_REC.ricochet);
  sys.voices.layer(v, sys.bank.ricochet(pick('ric', FX_N, sys.rnd)), rec ? IMPACT_REC.synth : 1, 1 + (sys.rnd() - 0.5) * 0.2);
  if (rec) sys.voices.layer(v, rec, IMPACT_REC.ricGain * sys.pack.gain(recKey), 1 + (sys.rnd() - 0.5) * 0.1);
}

// a spent case: the whole bounce sequence, or (single) one landing at level k (0..1)
export function casing(sys, type, pos, material, tag, k = 1, single = false) {
  if (!ready(sys)) return;
  const surf = stepSurface(material, tag || material || sys.world.map.ground);
  const v = placed(sys, pos, 0.35, PRIORITY.casing, 0.32 * k, 0.7, false);
  if (v) sys.voices.layer(v, sys.bank.casing(surf, type || 'rifle', pick('c' + surf, FX_N, sys.rnd), single), 1, 1 + (sys.rnd() - 0.5) * 0.12);
}

// something breaking (src/destruct.js): kind glass | vglass | crate | pallet | tyre | lamp, level 1..2
export function breaking(sys, kind, level, pos) {
  if (!ready(sys)) return;
  const big = level >= 2 || kind === 'crate' || kind === 'pallet' || kind === 'tyre';
  const v = placed(sys, pos, big ? 1 : 0.7, PRIORITY.impact * 3, big ? 0.9 : 0.6, 1.6);
  if (v) sys.voices.layer(v, sys.bank.breaking(kind, level, pick('b' + kind + level, 2, sys.rnd)), 1, 1 + (sys.rnd() - 0.5) * 0.1);
}

export function bodyFall(sys, pos, material, tag) {
  if (!ready(sys)) return;
  const surf = stepSurface(material, tag || sys.world.map.ground);
  const v = placed(sys, pos, 0.8, PRIORITY.body, 0.9, 0.9);
  if (v) sys.voices.layer(v, sys.bank.bodyFall(surf, pick('f' + surf, FX_N, sys.rnd)), 1, 1 + (sys.rnd() - 0.5) * 0.08);
}
