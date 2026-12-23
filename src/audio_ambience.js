// Ambience: per map a looped bed, up to three positioned loops (sea edge, traffic, machinery) and one-shots
// scattered around the listener at natural intervals (birds, gulls, dogs, horns, cranes, gusts...), all from
// the recorded pack (src/audio_pack.js, AMBIENCE in src/config_audio.js). Until the map's bed is decoded, or
// without the pack at all, the old synthesised bed (filtered noise and a low hum) plays instead, so there is
// never silence. Everything joins sys.amb (MIX.amb, ducked a little under gunfire by src/audio_mix_states.js).
// Driven by update(now) from AudioSys.update (or by tools at render time); nothing here runs per sound.
import { AMBIENCE, AMB_LOOPS, AMB_SCATTER, AMB_BED, PRIORITY, TIER, SPACE } from './config_audio.js';
import { Picker } from './audio_variants.js';

const P = { dist: 0, gain: 1, delay: 0, cutoff: 1e9, send: 0, sendIn: 0, sendOut: 0, occl: 0, back: 0, srcIn: 0, near: 1, mech: 1, thump: 1 };
const POS = { x: 0, y: 0, z: 0 };
const EMIT_EVERY = 0.1;   // s between positioned-loop updates

const drop = (n) => { if (n) { try { n.disconnect(); } catch (e) { /* already */ } } };
const stop = (s) => { if (s) { try { s.stop(); } catch (e) { /* not started */ } } };

export const ambienceFor = (map) => AMBIENCE[map] || AMBIENCE.default;

// every pack key a map's ambience uses
export function ambienceKeys(map) {
  const A = ambienceFor(map), keys = [A.bed[0]];
  for (const e of A.emit) keys.push(e.key);
  for (const s of A.shots) keys.push(...s.keys);
  return keys.filter((k, i) => keys.indexOf(k) === i);
}

// [loopStart, loopEnd] of a bed key (s), or null
export const loopOf = (key) => AMB_LOOPS[key] || null;

export class Ambience {
  constructor(sys) {
    this.sys = sys;
    this.map = ''; this.cfg = null;
    this.synth = null; this.bed = null; this.bed2 = null; this.bedOut = null; this.emit = [];
    this.indoor = 0; this._synthLevel = -1;
    this.next = []; this.live = []; this.picker = new Picker();
    this.lastEmit = -1; this.shots = 0;
  }

  // the synthesised fallback bed (always built; faded out while a recorded bed plays)
  start() {
    const sys = this.sys, ctx = sys.ctx;
    if (!ctx || this.synth) return;
    const out = ctx.createGain(); out.gain.value = 1; out.connect(sys.amb);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 0.4;
    // the 2 s noise three times at unrelated rates, each rate slowly wandering: the copies never line up again,
    // so the room tone indoors has no repeat to find
    const W = AMB_BED.wander;
    AMB_BED.noiseRates.forEach((rate, i) => {
      const n = ctx.createBufferSource(); n.buffer = sys.noiseBuf; n.loop = true; n.playbackRate.value = rate;
      const o = ctx.createOscillator(); o.frequency.value = W.hz[i];
      const d = ctx.createGain(); d.gain.value = W.depth * rate;
      o.connect(d); d.connect(n.playbackRate); o.start();
      n.connect(f); n.start(0, 0.7 * i);
    });
    const g = ctx.createGain(); g.gain.value = 0.035 / Math.sqrt(AMB_BED.noiseRates.length); // same power as one copy
    // two shallow swells at unrelated rates, so the level drifts without a period you can hear
    AMB_BED.synthLfo.forEach((hz, i) => {
      const lfo = ctx.createOscillator(); lfo.frequency.value = hz;
      const lg = ctx.createGain(); lg.gain.value = AMB_BED.synthSwell[i];
      lfo.connect(lg); lg.connect(g.gain); lfo.start();
    });
    f.connect(g); g.connect(out);
    const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 49;
    const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 110;
    const hg = ctx.createGain(); hg.gain.value = 0.012;
    hum.connect(hf); hf.connect(hg); hg.connect(out);
    hum.start();
    this.synth = out;
    // the beds join through a muffle stage that closes while the listener is indoors
    const bf = ctx.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 18000; bf.Q.value = 0.5;
    const bg = ctx.createGain(); bg.gain.value = 1;
    bf.connect(bg); bg.connect(sys.amb);
    this.bedOut = { f: bf, g: bg };
  }

  // a new map: drop the old map's loops and the buffers only it used, ask the pack for this one's
  setMap(map) {
    if (map === this.map && this.cfg) return;
    const old = this.map;
    this.map = map; this.cfg = ambienceFor(map);
    this._stopLoops();
    const pack = this.sys.pack;
    if (pack) {
      if (old) { const keep = new Set(ambienceKeys(map)); pack.release(ambienceKeys(old).filter((k) => !keep.has(k))); }
      pack.want(ambienceKeys(map));
    }
    const now = this.sys.ctx ? this.sys.ctx.currentTime : 0, rnd = this.sys.rnd;
    this.next = this.cfg.shots.map((s) => now + AMB_SCATTER.start + rnd() * (s.every[1] - s.every[0]) * 0.5);
  }

  // the pack arrived or left: (re)request this map's set; the loops start once decoded
  onPack() {
    this._stopLoops();
    if (this.sys.pack && this.map) this.sys.pack.want(ambienceKeys(this.map));
  }

  // per frame: start loops that became ready, move positioned loops, fire due one-shots
  update(now, weather) {
    const sys = this.sys;
    if (!sys.ctx || !this.cfg) return;
    if (!this.bed) this._startBed(now);
    this._room(now);
    if (this.emit.length < this.cfg.emit.length && this.bed) this._startEmitters(now);
    if (now - this.lastEmit >= EMIT_EVERY) { this.lastEmit = now; this._moveEmitters(now); }
    if (sys.pack) this._scatter(now, weather);
  }

  // two copies of the bed (AMB_BED): the second slower and elsewhere in the loop, each swayed by its own slow
  // LFO, so the sum does not repeat on the loop length
  _startBed(now) {
    const sys = this.sys, pack = sys.pack, key = this.cfg.bed[0], B = AMB_BED;
    const buf = pack && pack.get(key);
    if (!buf) { this._synthTo(1, now); return; }
    const gain = this.cfg.bed[1] * (this.cfg.level ?? 1) * pack.gain(key) * B.split, to = this.bedOut ? this.bedOut.f : sys.amb;
    this.bed = this._sway(this._loop(buf, key, gain, to, now, 1, -B.pan), B.lfo[0], now);
    this.bed2 = this._sway(this._loop(buf, key, gain, to, now, B.rate2, B.pan), B.lfo[1], now);
    this._synthTo(this._roomLevel(), now);
  }

  // a slow LFO adding +-depth of the loop's level to its gain; the oscillator is kept for _stopLoops
  _sway(L, hz, now) {
    const ctx = this.sys.ctx, o = ctx.createOscillator(), d = ctx.createGain();
    o.frequency.value = hz; d.gain.value = 0;
    d.gain.setTargetAtTime(AMB_BED.depth * L.gain, now, AMB_SCATTER.fade / 3);
    o.connect(d); d.connect(L.g.gain);
    o.start(now + this.sys.rnd() / hz);
    L.lfo = o; L.nodes.push(d);
    return L;
  }

  // the synthesised bed doubles as room tone: full without a recorded bed, AMB_BED.roomTone x indoor with one
  _roomLevel() { return this.bed ? AMB_BED.roomTone * this.indoor : 1; }

  // follow the listener in and out: muffle the beds, raise the room tone (eased, AMB_BED.follow s)
  _room(now) {
    const target = Number.isFinite(this.sys.world.indoor) ? this.sys.world.indoor : 0;
    if (Math.abs(target - this.indoor) < 0.02) return;
    this.indoor = target;
    const B = AMB_BED, o = this.bedOut;
    if (o) {
      o.f.frequency.setTargetAtTime(18000 * Math.pow(B.indoorCut / 18000, target), now, B.follow / 3);
      o.g.gain.setTargetAtTime(1 - (1 - B.indoorGain) * target, now, B.follow / 3);
    }
    this._synthTo(this._roomLevel(), now);
  }

  _synthTo(v, now) {
    const g = this.synth && this.synth.gain;
    if (!g || Math.abs(this._synthLevel - v) < 0.01) return;
    this._synthLevel = v;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(v, now, AMB_SCATTER.synthFade / 3);
  }

  // a looping source at a random point of its loop, faded in; returns { src, g, nodes }
  _loop(buf, key, gain, to, now, rate = 1, side = 0) {
    const ctx = this.sys.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), lp = loopOf(key);
    src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
    let a = 0, b = buf.duration;
    if (lp && lp[1] <= buf.duration + 0.01 && lp[1] > lp[0]) { a = lp[0]; b = Math.min(lp[1], buf.duration); src.loopStart = a; src.loopEnd = b; }
    g.gain.value = 0;
    g.gain.setTargetAtTime(gain, now, AMB_SCATTER.fade / 3);
    const pan = side && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(g);
    if (pan) { pan.pan.value = side; g.connect(pan); pan.connect(to); } else g.connect(to);
    src.start(now, a + this.sys.rnd() * (b - a));
    return { src, g, nodes: pan ? [g, pan] : [g], gain };
  }

  _startEmitters(now) {
    const sys = this.sys, ctx = sys.ctx;
    for (let i = this.emit.length; i < this.cfg.emit.length; i++) {
      const e = this.cfg.emit[i], buf = sys.pack && sys.pack.get(e.key);
      if (!buf) return;
      const lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 18000; lpf.Q.value = 0.5;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) { lpf.connect(pan); pan.connect(sys.amb); } else lpf.connect(sys.amb);
      const L = this._loop(buf, e.key, e.gain * (this.cfg.level ?? 1) * sys.pack.gain(e.key), lpf, now);
      L.nodes.push(lpf); if (pan) L.nodes.push(pan);
      L.lpf = lpf; L.pan = pan; L.e = e;
      this.emit.push(L);
    }
    this._moveEmitters(now);
  }

  // distance gain, air absorption and pan of each positioned loop (no rays: the sea is not occluded)
  _moveEmitters(now) {
    const sys = this.sys, W = sys.world;
    for (const L of this.emit) {
      const e = L.e;
      W.place(e.at[0], e.at[1], e.at[2], e.ref / SPACE.ref, P, false);
      L.g.gain.setTargetAtTime(L.gain * P.gain, now, 0.15);
      L.lpf.frequency.setTargetAtTime(Math.min(18000, P.cutoff), now, 0.15);
      if (L.pan) { POS.x = e.at[0]; POS.y = e.at[1]; POS.z = e.at[2]; L.pan.pan.setTargetAtTime(sys.relPan(POS) * SPACE.panWidth, now, 0.1); }
    }
  }

  // one-shots: each entry fires at a random interval; animal calls thin out in rain, gusts come more in wind
  _scatter(now, weather) {
    const sys = this.sys, S = AMB_SCATTER, rnd = sys.rnd, shots = this.cfg.shots;
    const rain = weather ? weather.rain || 0 : 0, wind = weather ? weather.wind || 0 : 0;
    for (let i = this.live.length - 1; i >= 0; i--) if (this.live[i] <= now) this.live.splice(i, 1);
    for (let i = 0; i < shots.length; i++) {
      if (now < this.next[i]) continue;
      const s = shots[i];
      const k = s.wind ? 1 + wind * S.windRate : 1;
      this.next[i] = now + (s.every[0] + rnd() * (s.every[1] - s.every[0])) / k;
      if (s.bio && rain > 0.3 && rnd() > S.rainBio) continue;
      if (this.live.length >= S.maxLive) continue;
      this._fire(s, i, now);
    }
  }

  _fire(s, i, now) {
    const sys = this.sys, W = sys.world, rnd = sys.rnd, S = AMB_SCATTER;
    const key = this.picker.item('a' + this.map + i, s.keys, rnd, S.noRepeat);
    const buf = key && sys.pack.get(key);
    if (!buf) return;
    if (s.at) { const p = s.at[this.picker.pick('p' + this.map + i, s.at.length, rnd, 0)]; POS.x = p[0]; POS.y = p[1]; POS.z = p[2]; } else {
      const a = rnd() * Math.PI * 2, d = s.dist[0] + rnd() * (s.dist[1] - s.dist[0]);
      POS.x = W.x + Math.cos(a) * d; POS.z = W.z + Math.sin(a) * d; POS.y = W.y + (s.up || 0);
    }
    W.place(POS.x, POS.y, POS.z, S.reach, P, false);
    const gain = s.gain * sys.pack.gain(key) * P.gain * Math.pow(10, ((rnd() * 2 - 1) * S.db) / 20);
    const v = sys.voices.open({ prio: PRIORITY.amb * gain, tier: TIER.amb, at: now + P.delay, dur: buf.duration, pos: POS, gain, cutoff: P.cutoff, sendIn: P.sendIn * 0.5, sendOut: P.sendOut * 0.5, bus: sys.amb });
    if (!v) return;
    const rate = Math.pow(2, ((rnd() * 2 - 1) * S.semis) / 12);
    sys.voices.layer(v, buf, 1, rate);
    this.live.push(v.end);
    this.shots++;
  }

  _stopLoops() {
    for (const L of [this.bed, this.bed2, ...this.emit]) {
      if (!L) continue;
      stop(L.src); drop(L.src); stop(L.lfo); drop(L.lfo);
      for (const n of L.nodes) drop(n);
    }
    this.bed = null; this.bed2 = null; this.emit = [];
  }

  stats() { return { map: this.map, bed: !!this.bed, emitters: this.emit.length, oneShots: this.shots, synth: this._synthLevel > 0, room: this.indoor }; }
}
