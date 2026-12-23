// Weather sound, synthesised like src/audio.js: a looping rain hiss with a patter layer, gusting wind and
// distant thunder. Rain is muffled (low-passed and quieter) when the player is under cover.
// Plugs into the game's AudioSys (its context, weather bus and noise buffer) once that exists.
// Everything joins `audio.weatherBus` (MIX.weather -> the mix) instead of the master, so the weather level
// is a tunable of its own and not a bypass; a thunder one-shot disconnects its chain when it ends.
import { WX_CHANGE } from './config_weather_change.js';

const MUFFLE_HZ = [9000, 900]; // rain low-pass cutoff: open sky, fully sheltered
const drop = (n) => { if (n) { try { n.disconnect(); } catch (e) { /* already */ } } };

export class WeatherAudio {
  constructor(audio) {
    this.audio = audio;
    this.nodes = null;
  }

  // the weather bus when the mix has one (MIX.weather), else the master so an old graph still sounds
  _out() { const A = this.audio; return A.weatherBus || A.master; }

  _build() {
    const A = this.audio, ctx = A.ctx;
    if (!ctx || !A.noiseBuf || !A.master) return false;
    const bus = this._out();
    const src = (rate) => { const s = ctx.createBufferSource(); s.buffer = A.noiseBuf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const filt = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q || 0.7; return n; };
    const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    // rain: broadband hiss + a brighter patter band, through one muffle low-pass
    const muffle = filt('lowpass', MUFFLE_HZ[0], 0.5), rainG = gain(0);
    const hiss = src(1), hp = filt('highpass', 500, 0.5), hissG = gain(0.55);
    hiss.connect(hp); hp.connect(hissG); hissG.connect(muffle);
    const pat = src(1.37), bp = filt('bandpass', 3200, 0.9), patG = gain(0.35);
    pat.connect(bp); bp.connect(patG); patG.connect(muffle);
    muffle.connect(rainG); rainG.connect(bus);
    // a metal roof overhead: a ringing patter band that bypasses the muffle (the roof itself is what rings)
    const M = WX_CHANGE.roofMetal, tin = src(1.91), tbp = filt('bandpass', M.hz, M.q), metalG = gain(0);
    tin.connect(tbp); tbp.connect(metalG); metalG.connect(bus);
    // wind: low rumble + a soft whistle band, gain follows the gusts
    const wsrc = src(0.6), wlp = filt('lowpass', 420, 0.6), wbp = filt('bandpass', 900, 3), windG = gain(0), wbG = gain(0.18);
    wsrc.connect(wlp); wlp.connect(windG); wsrc.connect(wbp); wbp.connect(wbG); wbG.connect(windG);
    windG.connect(bus);
    this.nodes = { muffle, rainG, windG, wbp, metalG };
    return true;
  }

  // per frame: target loop gains (0..1), shelter 0..1, gust 0..1, metal 0..1 (rain on a metal roof overhead)
  update(rain, wind, shelter, gust, metal = 0) {
    if (!this.nodes && !this._build()) return;
    const ctx = this.audio.ctx, t = ctx.currentTime, n = this.nodes;
    n.rainG.gain.setTargetAtTime(rain * (1 - 0.55 * shelter) * 0.32, t, 0.25);
    n.muffle.frequency.setTargetAtTime(MUFFLE_HZ[0] + (MUFFLE_HZ[1] - MUFFLE_HZ[0]) * shelter, t, 0.2);
    n.windG.gain.setTargetAtTime(wind * (0.35 + 0.65 * gust) * (1 - 0.4 * shelter) * 0.3, t, 0.4);
    n.wbp.frequency.setTargetAtTime(700 + 600 * gust, t, 0.5);
    n.metalG.gain.setTargetAtTime(rain * metal * WX_CHANGE.roofMetal.gain * 0.32, t, 0.3);
  }

  // A thunder roll from a strike `dist` 0..1 away (0 = close: a crack before the rumble).
  thunder(dist, loud) {
    const A = this.audio, ctx = A.ctx;
    if (!ctx || (!A.offline && ctx.state !== 'running') || !A.noiseBuf) return;
    const t = ctx.currentTime, dur = 3 + dist * 2.5;
    const s = ctx.createBufferSource(); s.buffer = A.noiseBuf; s.loop = true; s.playbackRate.value = 0.45;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(dist < 0.4 ? 1600 : 500, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + dur);
    const g = ctx.createGain(), peak = 0.55 * loud * (1 - dist * 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.08 + dist * 0.5);
    g.gain.setTargetAtTime(peak * 0.5, t + 0.6, 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(lp); lp.connect(g); g.connect(this._out());
    s.start(t); s.stop(t + dur + 0.1);
    s.onended = () => { drop(s); drop(lp); drop(g); }; // a strike is a one-shot: no node outlives it
  }

  silence() {
    if (!this.nodes) return;
    const t = this.audio.ctx.currentTime;
    this.nodes.rainG.gain.setTargetAtTime(0, t, 0.15);
    this.nodes.windG.gain.setTargetAtTime(0, t, 0.15);
    this.nodes.metalG.gain.setTargetAtTime(0, t, 0.15);
  }
}
