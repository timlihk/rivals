// Voices: one placed sound = its layers (buffer sources) -> gain -> low-pass (distance, occlusion,
// head shadow) -> panner (HRTF or equal-power, or none for the player's own sounds) -> the sfx bus, with
// sends into the shared indoor / outdoor reverbs. Equal-power mode uses a stereo panner with a limited
// width (a hard-panned source sounds unnatural) plus a head-shadow low-pass for sources behind. A cap keeps the node count bounded (the iPad): above it
// the quietest, least important voice is faded out, or the new sound is dropped if it matters less.
import { VOICES, SPACE, TIER, PRIORITY, VOICE_EVOLVE } from './config_audio.js';

// the tier of a sound class given by its PRIORITY weight (everything not named is TIER.other)
export function tierOf(weight) {
  const P = PRIORITY;
  return weight === P.own ? TIER.own : weight === P.crack ? TIER.crack : weight === P.explosion ? TIER.explosion
    : weight === P.stepFoe ? TIER.stepFoe : weight === P.shot ? TIER.shot : weight === P.ui ? TIER.ui : weight === P.amb ? TIER.amb : TIER.other;
}

export class VoicePool {
  constructor(sys) {
    this.sys = sys;
    this.live = [];
    this.cap = VOICES.medium;
    this.hrtf = false;
    this.started = 0; this.dropped = 0; this.stolen = 0;
    this._top = [null, null, null];
    this._evP = { dist: 0, gain: 1, delay: 0, cutoff: 1e9, mech: 1, thump: 1, near: 1, send: 0, sendIn: 0, sendOut: 0, occl: 0, back: 0, srcIn: 0 };
  }

  setQuality(level, touch) {
    this.cap = touch ? Math.min(VOICES.touch, VOICES[level] || VOICES.medium) : VOICES[level] || VOICES.medium;
  }

  // free voices whose sound has ended
  sweep(now) {
    const L = this.live;
    for (let i = L.length - 1; i >= 0; i--) if (L[i].end <= now) { this._free(L[i]); L.splice(i, 1); }
  }

  get count() { return this.live.length; }

  // o: { prio, tier (TIER.*), at (ctx time), dur, pos: {x,y,z} | null, pan (-1..1, used without pos), gain,
  //      cutoff, sendIn, sendOut, bus }. Returns a voice (call voice.layer(...) to add sounds) or null if dropped.
  open(o) {
    const sys = this.sys, ctx = sys.ctx;
    this.sweep(ctx.currentTime);
    const tier = o.tier || TIER.other;
    if (this.live.length >= this.cap) {
      const lo = this._victim(ctx.currentTime);
      if (!lo || lo.t > tier || (lo.t === tier && lo.p >= o.prio)) { this.dropped++; return null; }
      this._kill(lo.v);
      this.stolen++;
    }
    const v = {
      prio: o.prio, tier, end: o.at + o.dur, at: o.at, nodes: [], srcs: [], dying: false,
      input: null, out: null, panNode: null, filter: null,
      evolve: false, baseGain: 0, reach: 0, curGain: o.gain, curCut: 22000, evolveAt: o.at,
    };
    // numbers, not the caller's object: audio_events.js reuses one POS for every sound
    if (o.pos) { v.px = o.pos.x; v.py = o.pos.y; v.pz = o.pos.z; }
    const g = ctx.createGain();
    g.gain.value = o.gain;
    v.out = g; v.nodes.push(g);
    let head = g;
    if ((o.cutoff && o.cutoff < 18000) || (o.evolve && o.pos)) {
      const f = ctx.createBiquadFilter();
      const initCut = o.cutoff && o.cutoff < 22000 ? o.cutoff : 22000;
      f.type = 'lowpass'; f.frequency.value = initCut; f.Q.value = 0.5;
      head.connect(f); head = f; v.nodes.push(f);
      v.filter = f; v.curCut = initCut;
    }
    if (o.evolve && o.pos && o.reach > 0) {
      v.evolve = true;
      v.baseGain = Number.isFinite(o.baseGain) ? o.baseGain : o.gain;
      v.reach = o.reach;
      v.evolveAt = Math.max(ctx.currentTime, o.at);
    }
    // reverb sends are taken before the panner: the room is heard all around, not only from the source side
    if (o.sendIn > 0.001 && sys.revIn) v.nodes.push(send(ctx, head, sys.revIn, o.sendIn));
    if (o.sendOut > 0.001 && sys.revOut) v.nodes.push(send(ctx, head, sys.revOut, o.sendOut));
    const pan = o.pos && !this.hrtf ? sys.relPan(o.pos) * SPACE.panWidth : o.pan || 0;
    if (o.pos && (this.hrtf || !ctx.createStereoPanner)) {
      const p = this._panner(o.pos);
      head.connect(p); head = p; v.nodes.push(p);
    } else if ((o.pos || pan) && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      head.connect(p); head = p; v.nodes.push(p);
      if (o.pos) v.panNode = p; // dead-ahead still gets a node so a later turn can move it
    }
    head.connect(o.bus || sys.sfx);
    v.input = g;
    this.live.push(v);
    this.started++;
    this._trimOver();
    return v;
  }

  // the voice to steal: lowest tier first, then the lowest priority. A voice past its loud start matters
  // less: priority fades with age (tails are quiet) and after TIER.hold s it drops to tier `other` (held
  // loops keep theirs). Returns a scratch record { v, t, p } or null.
  _victim(now) {
    const r = this._lo || (this._lo = { v: null, t: 0, p: 0 });
    r.v = null;
    for (const v of this.live) {
      if (v.dying) continue;
      const age = Math.max(0, now - v.at);
      const t = age > TIER.hold && v.end !== Infinity ? Math.min(v.tier || TIER.other, TIER.other) : v.tier || TIER.other;
      const p = v.prio * Math.exp(-age / VOICES.ageTau);
      if (!r.v || t < r.t || (t === r.t && p < r.p)) { r.v = v; r.t = t; r.p = p; }
    }
    return r.v ? r : null;
  }

  // equal-power pans are baked at open(); the listener turns every frame, so recompute them.
  // HRTF panners track the listener on their own. One scratch point, no per-voice allocation.
  orient() {
    const at = this.sys._panAt;
    if (!at) return;
    const L = this.live;
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      if (!v.panNode || v.dying) continue;
      at.x = v.px; at.y = v.py; at.z = v.pz;
      const c = Math.max(-1, Math.min(1, this.sys.relPan(at) * SPACE.panWidth));
      if (v.panNode.pan.value !== c) v.panNode.pan.value = c;
    }
  }

  // Refresh distance and occlusion for at most one long positional voice per frame (prioritizing
  // the loudest three, >= VOICE_EVOLVE.every s apart). Independent of panNode so HRTF updates too.
  refresh(now) {
    const E = VOICE_EVOLVE, L = this.live, top = this._top;
    top[0] = top[1] = top[2] = null;
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      if (!v.evolve || v.dying || v.end <= now || !v.filter || !v.out) continue;
      if (!top[0] || v.curGain > top[0].curGain) { top[2] = top[1]; top[1] = top[0]; top[0] = v; }
      else if (!top[1] || v.curGain > top[1].curGain) { top[2] = top[1]; top[1] = v; }
      else if (!top[2] || v.curGain > top[2].curGain) { top[2] = v; }
    }
    let pick = null;
    for (let i = 0; i < 3; i++) {
      const v = top[i];
      if (!v || now - v.evolveAt < E.every) continue;
      if (!pick || v.evolveAt < pick.evolveAt) pick = v;
    }
    if (!pick) return 0;
    pick.evolveAt = now;
    const P = this._evP;
    this.sys.world.place(pick.px, pick.py, pick.pz, pick.reach, P, true);
    const nextGain = pick.baseGain * P.gain;
    let nextCut = P.cutoff;
    if (!this.hrtf) nextCut *= 1 - (1 - SPACE.behind) * P.back;
    nextCut = Math.max(20, Math.min(22000, nextCut));
    if (Math.abs(nextGain - pick.curGain) >= E.gainEps) {
      pick.out.gain.setTargetAtTime(nextGain, now, E.tau);
      pick.curGain = nextGain;
    }
    if (Math.abs(nextCut - pick.curCut) >= E.cutEps) {
      pick.filter.frequency.setTargetAtTime(nextCut, now, E.tau);
      pick.curCut = nextCut;
    }
    return 1;
  }

  // a burst may exceed the cap by VOICES.over (the stolen voice is still fading). Past that,
  // drop the oldest fades now so the node count cannot climb for the rest of the fight.
  _trimOver() {
    const ceiling = this.cap + (VOICES.over > 0 ? VOICES.over : 0);
    const L = this.live;
    for (let i = 0; i < L.length && L.length > ceiling;) {
      if (!L[i].dying) { i++; continue; }
      this._free(L[i]);
      L.splice(i, 1);
    }
  }

  // add a layer: buffer at gain, playback rate, starting `delay` s after the voice's start
  layer(v, buf, gain = 1, rate = 1, delay = 0) {
    if (!v || !buf) return null;
    const ctx = this.sys.ctx, s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    let n = s;
    if (gain !== 1) { const g = ctx.createGain(); g.gain.value = gain; s.connect(g); n = g; v.nodes.push(g); }
    n.connect(v.input);
    const t = v.at + delay;
    s.start(t);
    v.srcs.push(s);
    const end = t + buf.duration / rate + 0.05;
    if (end > v.end) v.end = end;
    return s;
  }

  _panner(pos) {
    const ctx = this.sys.ctx, p = ctx.createPanner();
    p.panningModel = this.hrtf ? 'HRTF' : 'equalpower';
    p.distanceModel = 'linear'; p.rolloffFactor = 0; p.refDistance = 1; p.maxDistance = 10000;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    return p;
  }

  _kill(v) {
    const t = this.sys.ctx.currentTime;
    v.dying = true;
    try {
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setValueAtTime(v.out.gain.value, t);
      v.out.gain.linearRampToValueAtTime(0, t + VOICES.steal);
      for (const s of v.srcs) s.stop(t + VOICES.steal + 0.01);
    } catch (e) { /* a source that had not started yet */ }
    v.end = t + VOICES.steal + 0.03;
  }

  _free(v) {
    for (const s of v.srcs) { try { s.disconnect(); } catch (e) { /* already */ } }
    for (const n of v.nodes) { try { n.disconnect(); } catch (e) { /* already */ } }
    v.srcs.length = 0; v.nodes.length = 0;
  }

  stopAll() { const t = this.sys.ctx ? this.sys.ctx.currentTime : 0; for (const v of this.live) this._kill(v); this.sweep(t + 1); }
}

function send(ctx, from, to, level) {
  const s = ctx.createGain();
  s.gain.value = level;
  from.connect(s); s.connect(to);
  return s;
}
