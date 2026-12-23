// Synthesised sounds of the special weapons (used by audio.js): shots of the rocket launcher, railgun,
// plasma rifle, minigun (fallback), grenade launcher and crossbow, handling noises, the rocket's rumble, and two looping voices (minigun spin whine and the
// flamethrower roar) whose level follows the game every frame. Round-2 weapons: audio_weapons2.js.
import { specialShot2, specialSfx2, buildArcVoice } from './audio_weapons2.js';
import { LOOPS, TIER } from './config_audio.js';

// One shot. a: AudioSys; att: distance attenuation; delay: s of sound travel. Returns false if unknown.
export function specialShot(a, kind, att, pan, delay, far) {
  if (kind === 'bazooka') {
    a.noise({ type: 'lowpass', f0: 1800, f1: 200, dur: 0.55, gain: 1.0 * att, pan, rev: 0.8, delay });
    a.tone({ f0: 90, f1: 30, dur: 0.4, gain: 0.9 * att, pan, delay });
    a.noise({ type: 'bandpass', f0: 600, f1: 2400, q: 0.8, dur: 0.5, gain: 0.3 * att, pan, delay: delay + 0.02 });
    return true;
  }
  if (kind === 'railgun') {
    a.tone({ f0: 2400, f1: 180, dur: 0.35, gain: 0.35 * att, pan, type: 'sawtooth', delay });
    a.noise({ type: 'bandpass', f0: 3000, f1: 500, q: 0.7, dur: 0.3, gain: 0.8 * att, pan, rev: 0.7, delay });
    a.tone({ f0: 70, f1: 28, dur: 0.45, gain: 1.0 * att, pan, delay });
    return true;
  }
  if (kind === 'plasma') {
    a.tone({ f0: 1500, f1: 420, dur: 0.11, gain: 0.22 * att, pan, type: 'sawtooth', delay });
    a.tone({ f0: 240, f1: 120, dur: 0.08, gain: 0.3 * att, pan, type: 'square', delay });
    a.noise({ type: 'bandpass', f0: 4200, q: 1.5, dur: 0.06, gain: 0.2 * att, pan, delay });
    return true;
  }
  if (kind === 'minigun') {
    a.noise({ type: 'bandpass', f0: far ? 800 : 1500, q: 0.7, dur: 0.055, gain: 0.42 * att, pan, rev: 0.25, delay });
    a.tone({ f0: 150, f1: 60, dur: 0.05, gain: 0.32 * att, pan, delay });
    return true;
  }
  if (kind === 'gl') {
    a.tone({ f0: 125, f1: 48, dur: 0.2, gain: 0.85 * att, pan, delay });
    a.tone({ f0: 420, f1: 170, dur: 0.07, gain: 0.25 * att, pan, type: 'triangle', delay });
    a.noise({ type: 'lowpass', f0: 800, dur: 0.16, gain: 0.5 * att, pan, rev: 0.4, delay });
    return true;
  }
  if (kind === 'crossbow') {
    // a twang and a soft thwack; quiet, so it barely carries
    const k = att * att;
    a.tone({ f0: 230, f1: 150, dur: 0.24, gain: 0.22 * k, pan, type: 'triangle', delay });
    a.tone({ f0: 470, f1: 300, dur: 0.12, gain: 0.08 * k, pan, type: 'sawtooth', delay });
    a.noise({ type: 'highpass', f0: 2600, dur: 0.035, gain: 0.18 * k, pan, delay });
    return true;
  }
  return kind === 'flamer' || specialShot2(a, kind, att, pan, delay); // the flame is the loop below
}

// Short handling / impact noises by name. dist / pan only matter for sounds out in the world.
export function specialSfx(a, name, dist = 0, pan = 0) {
  const att = 1 / (1 + dist * 0.06);
  switch (name) {
    case 'thunk': a.noise({ type: 'lowpass', f0: 700, dur: 0.08, gain: 0.45 * att, pan }); a.tone({ f0: 170, f1: 85, dur: 0.08, gain: 0.3 * att, pan }); break;
    case 'drum': a.click(1700, 0.26); a.noise({ type: 'bandpass', f0: 900, q: 1.6, dur: 0.06, gain: 0.16, delay: 0.05 }); break;
    case 'cock': a.noise({ type: 'bandpass', f0: 500, f1: 1400, q: 1.1, dur: 0.5, gain: 0.16 }); a.tone({ f0: 180, f1: 260, dur: 0.45, gain: 0.05, type: 'sawtooth' }); break;
    case 'nock': a.click(2300, 0.2); a.noise({ type: 'bandpass', f0: 1200, q: 2, dur: 0.05, gain: 0.1, delay: 0.03 }); break;
    case 'hiss': a.noise({ type: 'highpass', f0: 3500, dur: 0.35, gain: 0.12, attack: 0.02 }); break;
    case 'ignite': a.click(3000, 0.2); a.noise({ type: 'lowpass', f0: 1200, f1: 300, dur: 0.3, gain: 0.3, delay: 0.04 }); break;
    case 'boltOpen': a.click(2000, 0.3); a.noise({ type: 'bandpass', f0: 1300, f1: 900, q: 2, dur: 0.12, gain: 0.18, delay: 0.05 }); break;
    case 'boltClose': a.noise({ type: 'bandpass', f0: 900, f1: 1500, q: 2, dur: 0.1, gain: 0.18 }); a.click(3200, 0.34, 0.09); break;
    case 'rumble': a.noise({ type: 'lowpass', f0: 260, f1: 60, dur: 2.2, gain: 0.9 * att, pan, rev: 0.6, delay: Math.min(0.3, dist / 343) + 0.05 }); break;
    default: specialSfx2(a, name, att, pan); break;
  }
}

// A continuous voice that is silent until its level rises. set(level 0..1, pan, att) every frame.
// It holds one slot in the voice pool (so the iPad voice cap applies to it) and its chain joins the sfx
// bus; a level of 0 releases it, the pool frees the nodes on its next sweep, and a steal by the pool is
// noticed on the next set() so the loop can be rebuilt. The reaper runs off the buffer source's onended,
// so nothing has to tick the loop from outside (pause, death, round end, map change all call set(0)).
export class LoopVoice {
  constructor(a, kind) { this.a = a; this.kind = kind; this.nodes = null; this.voice = null; this.level = 0; }

  set(level, pan = 0, att = 1) {
    const a = this.a, ctx = a.ctx;
    if (!ctx || (!a.offline && ctx.state !== 'running')) return;
    const t = ctx.currentTime, k = level * att;
    // stolen or swept: the chain is dead, so forget it (a later frame rebuilds if still wanted)
    if (this.voice && (this.voice.dying || this.voice.end <= t)) { this.nodes = null; this.voice = null; this.level = 0; }
    if (!this.nodes) {
      if (k < LOOPS.build) return;
      if (!this._build()) return; // no context, no pool, or the pool is full: silent until a later frame
    }
    if (k <= LOOPS.silent) { this.release(); return; }
    const n = this.nodes;
    if (this.voice) this.voice.end = t + LOOPS.hold; // still being driven: keep the slot (a silent owner is reaped)
    if (Math.abs(k - this.level) < LOOPS.levelStep && Math.abs(level - (this.pitch ?? level)) < LOOPS.pitchStep) return;
    this.level = k; this.pitch = level;
    n.gain.gain.setTargetAtTime(k * (LOOPS.gain[this.kind] || LOOPS.gain.spin), t, 0.05);
    if (n.pan) n.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
    if (this.kind === 'spin') {
      n.osc.frequency.setTargetAtTime(LOOPS.spinHz + 190 * level, t, 0.06);
      n.filter.frequency.setTargetAtTime(500 + 2600 * level, t, 0.06);
    }
  }

  // fade out, stop the sources and hand the voice back; the chain disconnects when the fade ends
  release() {
    const n = this.nodes, v = this.voice, ctx = this.a.ctx;
    this.nodes = null; this.voice = null; this.level = 0;
    if (!n) return false;
    const t = ctx ? ctx.currentTime : 0;
    try {
      const g = n.gain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(LOOPS.silent, g.value), t);
      g.exponentialRampToValueAtTime(LOOPS.silent, t + LOOPS.fade);
    } catch (e) { /* the node is already gone */ }
    n.src.onended = () => freeChain(n);
    for (const s of n.srcs) { try { s.stop(t + LOOPS.fade + 0.02); } catch (e) { /* not started */ } }
    if (v) v.end = t + LOOPS.fade + 0.05; // the pool's sweep frees the voice and its nodes
    else freeChain(n);
    return true;
  }

  _build() {
    const a = this.a, ctx = a.ctx, V = a.voices;
    if (!V || !a.sfx) return false;
    // one slot of the shared pool: the cap, the steal and the sweep apply to a loop like any other voice
    const v = V.open({ prio: LOOPS.prio, tier: TIER.loop, at: ctx.currentTime, dur: 1, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0, bus: a.sfx });
    if (!v) return false;
    v.end = Infinity; // held until release() or a steal
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    const nodes = [gain, filter], srcs = [];
    let osc = null, src = null, pan = null;
    if (this.kind === 'arc') {
      const h = buildArcVoice(ctx, a.noiseBuf, filter);
      src = h.src; srcs.push(h.src, h.lfo, h.buzz); nodes.push(h.chop, h.lg, h.bg);
    } else if (this.kind === 'spin') {
      osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = LOOPS.spinHz;
      filter.type = 'bandpass'; filter.Q.value = 1.4;
      const og = ctx.createGain(); og.gain.value = 0.5;
      osc.connect(og); og.connect(filter); osc.start();
      const ng = ctx.createGain(); ng.gain.value = 0.25;
      src = ctx.createBufferSource(); src.buffer = a.noiseBuf; src.loop = true;
      src.connect(ng); ng.connect(filter); src.start();
      srcs.push(src, osc); nodes.push(og, ng);
    } else {
      // roar: low rumble with a fluttering top
      filter.type = 'lowpass'; filter.frequency.value = 950; filter.Q.value = 0.7;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 9;
      const lg = ctx.createGain(); lg.gain.value = 260;
      lfo.connect(lg); lg.connect(filter.frequency); lfo.start();
      src = ctx.createBufferSource(); src.buffer = a.noiseBuf; src.loop = true;
      src.connect(filter); src.start();
      srcs.push(src, lfo); nodes.push(lg);
    }
    if (ctx.createStereoPanner) { pan = ctx.createStereoPanner(); nodes.push(pan); }
    filter.connect(gain);
    if (pan) { gain.connect(pan); pan.connect(v.input); } else gain.connect(v.input);
    for (const n of nodes) v.nodes.push(n);
    for (const s of srcs) v.srcs.push(s);
    this.voice = v;
    this.nodes = { gain, pan, osc, filter, src, srcs, nodes };
    return true;
  }
}

function freeChain(n) {
  for (const x of n.nodes) drop(x);
  for (const x of n.srcs) drop(x);
}

const drop = (n) => { if (n) { try { n.disconnect(); } catch (e) { /* already */ } } };
