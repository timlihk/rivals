// What the audio engine knows about the world: the listener (camera) position and orientation, whether
// the listener is under cover (the weather's rain-cover grid doubles as a cheap indoor test), the map's
// ground and outdoor reverb, and per sound: distance, occlusion (two physics rays) and the source's own
// indoor-ness. place() fills a reusable record; nothing here allocates per call.
import { spatial, occlusionLevel, occlusion, behindness, distGain } from './audio_space.js';
import { WX_CHANGE } from './config_weather_change.js';
import { shelter } from './weather_cover.js';
import { SPACE, MAP_AUDIO } from './config_audio.js';

export class AudioWorld {
  constructor() {
    this.x = 0; this.y = 1.6; this.z = 0; this.fx = 0; this.fz = -1;
    this.indoor = 0; this.physics = null; this.water = null; this.grid = null; this.map = MAP_AUDIO.default; this.mapKey = '';
    this.rain = 0; this.nwWet = 1; this.hearQ = 1; this.hearS = 1;
    this.myTeam = -1; this.rays = 0;
    this.history = Array.from({length: SPACE.occl.slots}, () => ({at:-Infinity}));
    this._o = { gain: 1, cutoff: 1e9 };
  }

  // per frame from AudioSys.update: the camera is the listener
  sync(game) {
    if (game.mapKey !== this.mapKey || game.time < this.time || this.physics !== game.physics) {
      for (const h of this.history) h.at = -Infinity;
    }
    this.time = game.time;
    const cam = game.camera;
    if (cam && cam.matrixWorld) {
      const e = cam.matrixWorld.elements;
      this.x = e[12]; this.y = e[13]; this.z = e[14];
      const fx = -e[8], fz = -e[10], l = Math.hypot(fx, fz);
      if (l > 1e-4) { this.fx = fx / l; this.fz = fz / l; }
      this.ux = e[4]; this.uy = e[5]; this.uz = e[6]; this.dx = -e[8]; this.dy = -e[9]; this.dz = -e[10];
    }
    this.physics = game.physics || null;
    this.water = game.fx && game.fx.water ? game.fx.water : null;
    const w = game.weather;
    this.grid = w && w.grid ? w.grid : null;
    this.indoor = w && Number.isFinite(w.shelter) ? w.shelter : 0;
    // rain and wind cover sounds for the player's ears exactly as much as for the AI's (WEATHER.rules hear / shot)
    this.hearQ = w && w.rule ? w.rule.hear : 1; this.hearS = w && w.rule ? (w.rule.shot ?? 1) : 1;
    this.rain = w && w.p && w.p.precip && w.p.precip.kind === 'rain' ? (w.p.precip.density || 0) : 0;
    const wk = w && w.key ? w.key : 'clear';
    this.nwWet = (wk === 'humid' || wk === 'dusk' || wk === 'night' || wk === 'snow') ? 0 : wk === 'fog' ? 0.55 : 1;
    if (game.mapKey !== this.mapKey) { this.mapKey = game.mapKey || ''; this.map = MAP_AUDIO[this.mapKey] || MAP_AUDIO.default; }
    const R = game.roster;
    this.myTeam = R && R.teamOf && R.localId !== undefined ? R.teamOf(R.localId) : -1;
  }

  sourceIndoor(x, y, z) { return this.grid ? shelter(this.grid, x, y + 0.5, z) : 0; }

  // Nearby repeat events of the same reach share a brief history. The first
  // sound after a gap uses its own rays immediately. Opening is faster than closing.
  smoothLevel(x, y, z, reach, level) {
    const O = SPACE.occl;
    if (!Number.isFinite(this.time)) return level;
    let best = O.radius ** 2, near, oldest = this.history[0];
    for (const h of this.history) {
      if (h.at < oldest.at) oldest = h;
      if (this.time - h.at > O.memory || h.reach !== reach) continue;
      const d = (x-h.x)**2 + (y-h.y)**2 + (z-h.z)**2;
      if (d < best) { best = d; near = h; }
    }
    const h = near || oldest;
    if (near) {
      const tau = level < h.level ? O.opening : O.closing;
      level += (h.level - level) * Math.exp((h.at - this.time) / tau);
    }
    h.at = this.time; h.level = level; h.reach = reach;
    h.x = x; h.y = y; h.z = z;
    return level;
  }

  // fill out for a sound at (x, y, z) heard from the listener. reach: loudness / carry multiplier;
  // rays: test occlusion (skipped for quiet sounds far away)
  place(x, y, z, reach, out, rays = true) {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    out.dist = d;
    spatial(d, reach, out);
    const m = reach >= WX_CHANGE.loudReach ? this.hearS : this.hearQ; // the audible radius shrinks by m
    if (m < 1 && m > 0) out.gain = distGain(d / m, reach);
    let level = 0;
    if (rays && this.physics && d > 1.2) {
      const P = this.physics;
      this.rays++;
      const direct = P.los(this.x, this.y, this.z, x, y, z);
      if (!direct) { this.rays++; level = occlusionLevel(false, P.los(this.x, this.y + SPACE.occl.over, this.z, x, y + SPACE.occl.over, z)); }
      level = this.smoothLevel(x, y, z, reach, level);
    }
    out.occl = level;
    occlusion(level, this._o);
    out.gain *= this._o.gain;
    out.cutoff = Math.min(out.cutoff, this._o.cutoff);
    const back = behindness(this.fx, this.fz, dx, dz);
    out.back = back;
    const srcIn = this.sourceIndoor(x, y, z);
    out.srcIn = srcIn;
    // reverb: the source's room rings; a listener indoors also hears its own room
    out.sendIn = out.send * Math.max(srcIn * SPACE.indoorSend, 0.6 * this.indoor);
    out.sendOut = out.send * (1 - 0.85 * srcIn);
    return out;
  }

  // relation of a combatant team to the listener: 'mate' | 'foe'
  relation(team) { return this.myTeam >= 0 && team === this.myTeam ? 'mate' : 'foe'; }
}
