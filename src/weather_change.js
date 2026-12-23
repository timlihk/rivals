// Weather that changes during a match: drives the existing Weather (src/weather.js) through a seeded schedule
// (src/weather_change_plan.js) on a clock every player shares. While a change runs, the two presets are blended
// every frame (src/weather_mix.js) and the sky light is re-baked in a few small steps (src/weather_env_mix.js);
// between changes the weather is a plain preset, exactly as a fixed-weather match shows it.
//   start(w)  w: { wx, ws, wc, wt }: wc 0 does nothing; wt = the shared-clock ms the schedule counts from
//   play(sched, t) / seek(t)  tools: a given schedule on the local clock / jump to second t
//   stop()    back to fixed weather (a new match, a preview, a test switching presets)
import * as THREE from 'three';
import { WX_CHANGE } from './config_weather_change.js';
import { WEATHER } from './config.js';
import { changeSchedule, changeAt, cleanWc, stepWet, usableStart } from './weather_change_plan.js';
import { mixPreset, mixRules } from './weather_mix.js';
import { visionRange } from './weather_rules.js';
import { lightningSchedule } from './weather_presets.js';
import { setWindMix } from './weather_wind.js';
import { makeEnvMix } from './weather_env_mix.js';

const _fog = new THREE.Color(), _ground = new THREE.Color();
const inv = (v) => (v > 0 && Number.isFinite(v) ? 1 / v : 0);

export class WeatherChange {
  constructor(weather) {
    this.w = weather;
    this.sched = null; this.state = null; this.settled = ''; this.local = 0; this.wt = null;
    this.wet = 0; this.envStep = -1; this.envKey = '';
    this.envMix = makeEnvMix(weather.game.renderer, weather.veil.night);
  }

  get active() { return !!this.sched; }

  start(w) {
    this.stop();
    const wc = cleanWc(w && w.wc);
    if (!wc || !WX_CHANGE.bases.includes(w.wx)) return;
    this.sched = changeSchedule(w.ws >>> 0, wc, w.wx);
    if (this.sched.length < 2) { this.sched = null; return; }
    this.wt = this._sharedStart(w.wt);
    this.local = 0;
    const W = this.w;
    if (this.sched.some((s) => s.key === 'storm')) W.strikes = lightningSchedule(W.seed, 0, WX_CHANGE.horizon);
    W.si = 0; W.thunders.length = 0;
    this.wet = NaN; // the first frame takes the current wetness as it is (a late joiner arrives in it)
    this.frame(0);
  }

  // tools and tests: run a given schedule on the local clock from second t
  play(sched, t = 0) {
    this.stop();
    this.sched = sched; this.wt = null; this.local = t; this.wet = NaN;
    const W = this.w;
    W.strikes = lightningSchedule(W.seed, 0, WX_CHANGE.horizon); W.si = 0; W.thunders.length = 0;
    this.frame(0);
  }
  seek(t) { if (this.sched) { this.wt = null; this.local = t; this.frame(0); } }

  stop() {
    if (!this.sched) return;
    this.sched = null; this.state = null; this.settled = ''; this.envStep = -1;
    this.envMix.release();
  }

  // the shared clock (net.serverNow) when the host sent a start time this page can use, else null (local)
  _sharedStart(wt) {
    const net = this.w.game.net;
    if (!Number.isFinite(wt) || !net || !net.clock || net.clock.offset == null) return null;
    return usableStart(wt, net.serverNow()) ? wt : null;
  }

  clock(dt) {
    if (this.wt !== null) return Math.max(0, (this.w.game.net.serverNow() - this.wt) / 1000);
    const g = this.w.game;
    if (dt > 0 && dt < 1 && g._inMatch() && !g.paused) this.local += dt;
    return this.local;
  }

  // per frame, from Weather.frame before anything reads the preset
  frame(dt) {
    if (!this.sched || !this.w.base) return;
    const W = this.w, t = this.clock(dt);
    W.t = t;
    const st = changeAt(this.sched, t);
    this.state = st;
    if (st.k === 0) this._settle(st.a, dt);
    else this._blend(st, dt);
  }

  // between changes: the plain preset (applied once), with the ground drying or wetting on its own time
  _settle(key, dt) {
    const W = this.w;
    if (this.settled !== key) {
      this.settled = key;
      W.key = key;
      W.apply();
      this.envStep = -1;
      this.envMix.release();
    }
    this._wet(W.resolve(key).wet || 0, dt); // the preset's own wetness (W.p carries the lagging one)
  }

  _blend({ a, b, k }, dt) {
    const W = this.w, g = W.game, L = g.lighting, base = W.base;
    this.settled = '';
    const pa = W.resolve(a), pb = W.resolve(b);
    const p = mixPreset(pa, pb, k, base.fogD);
    W.key = k < 0.5 ? a : b;
    const wet = this._wetTarget(p.wet, dt);
    p.wet = wet;
    W.look(p, this._env(pa, pb, a + '>' + b, k));
    setWindMix(a, b, k);
    const R = WEATHER.rules, sight = L.sightFog ?? base.fogD;
    W.rule = mixRules(R[a] || R.clear, R[b] || R.clear, k);
    const ra = visionRange(a, pa.fog ?? sight), rb = visionRange(b, pb.fog ?? sight);
    const r = inv(ra) + (inv(rb) - inv(ra)) * k;
    W.range = r > 0 ? 1 / r : Infinity;
  }

  _wetTarget(target, dt) {
    this.wet = Number.isFinite(this.wet) ? stepWet(this.wet, target, dt) : target;
    return this.wet;
  }

  _wet(target, dt) {
    const before = this.wet, now = this._wetTarget(target, dt);
    if (Math.abs(now - target) < 1e-3 && before === now) return;
    this.w.setWet(now);
  }

  // sky light for the blend: re-baked when it has moved a step (WX_CHANGE.envSteps per change), at that step
  _env(pa, pb, pair, k) {
    const W = this.w, n = WX_CHANGE.envSteps[W.game.qualityLevel] || WX_CHANGE.envSteps.high, step = Math.round(k * n);
    if (step === this.envStep && pair === this.envKey && this.envTex) return this.envTex;
    this.envStep = step; this.envKey = pair;
    const pe = mixPreset(pa, pb, step / n, W.base.fogD);
    _fog.copy(W.weatheredFog(pe));
    _ground.copy(_fog).multiplyScalar(0.3);
    this.envTex = this.envMix.bake(W.base.envTex, pe.veil, _fog, _ground);
    return this.envTex;
  }

  warm() { if (this.w.base) this.envMix.warm(this.w.base.envTex, this.w.game.scene.fog.color); }
}
