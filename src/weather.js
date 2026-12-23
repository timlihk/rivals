// Weather: picks the preset for a match, re-grades the map's lighting from its own photographed-sky
// values, builds the rain-cover map when a map loads, and runs precipitation, overcast sky, lightning,
// screen-edge drops and weather sound every frame. The AI reads `visDist` / `hearMul`.
//   game.weather.set('storm', seed)  -> switch now (tests / screenshots)
import { pierDamp } from './pier_outfit.js';
import * as THREE from 'three';
import { WEATHER, damp } from './config.js';
import { PRESETS, pickWeather, resolveChoice, lightningSchedule, flashAt } from './weather_presets.js';
import { visionRange, perceivedDist, hearMulRule } from './weather_rules.js';
import { WeatherChange } from './weather_change.js';
import { withChange, cleanWc } from './weather_change_plan.js';
import { WX_CHANGE } from './config_weather_change.js';
import { RoofProbe } from './weather_roof.js';
import { buildCover, mergeMax, shelter } from './weather_cover.js';
import { renderTopDown } from './weather_cover_gpu.js';
import { WX_UNIFORMS, setCoverTexture, setWetClass } from './weather_surface.js';
import { NightLights } from './weather_lights.js';
import { Precipitation } from './weather_particles.js';
import { makeVeil, makeOvercastEnv } from './weather_sky.js';
import { configureNight } from './weather_night_sky.js';
import { NIGHT_MAP_PRESET, NIGHT_METER_REF, NIGHT_SKY } from './config_night.js';
import { makeLens } from './weather_lens.js';
import { pierClear } from './pier_air.js';
import { afterRain } from './hk_weather.js';
import { WeatherAudio } from './weather_audio.js';
import { setWindPreset, updateWind } from './weather_wind.js';
import { ATMOS } from './config_world.js';
import { RoofDrips } from './weather_drips.js';
import { Atmosphere } from './weather_atmos.js';
import { tierValue, FX_TABLET } from './config_fx_tablet.js';
import { isRealistic } from './rules.js';
import { motionLightningFlashMul } from './access_motion.js';

const _c = new THREE.Color(), _c2 = new THREE.Color(), _e = new THREE.Vector3(), _kc = new THREE.Vector3();
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const TIME_WRAP = 600; // s, keeps shader time small enough for float precision
const SHELTER_RATE = 6;
const SHELTER_SWITCH = 0.22; // s, smooth camera-switch transition (150-300 ms)

export function createShelterState() {
  return { body: 0, view: 0, viewRaw: 0, from: 0, blend: 1, key: '' };
}

// Track physical-body and active-view shelter independently; ease camera switches over 220 ms.
export function stepShelter(st, dt, bodyTarget, viewTarget, camKey) {
  if (!(dt > 0) || !Number.isFinite(dt)) return st;
  st.body = damp(st.body, bodyTarget, SHELTER_RATE, dt);
  if (st.key && camKey !== st.key) {
    st.from = st.view;
    st.viewRaw = viewTarget;
    st.blend = 0;
  } else {
    st.viewRaw = damp(st.viewRaw, viewTarget, SHELTER_RATE, dt);
  }
  st.key = camKey;
  if (st.blend < 1) {
    st.blend = Math.min(1, st.blend + dt / SHELTER_SWITCH);
    const u = st.blend, s = u * u * (3 - 2 * u);
    st.view = st.from + (st.viewRaw - st.from) * s;
  } else {
    st.view = st.viewRaw;
  }
  return st;
}
// Display level (exposure x luminance) the weathered fog colour is pulled toward, so an overcast sky, the
// fog and the cloud light from it read the same on every map whatever its photo's grade (the level the
// reference grade was measured at, kept so the weather looks the same as it always has).
const FOG_REF = 0.39;

export class Weather {
  constructor(game) {
    this.game = game;
    this.key = 'clear'; this.p = PRESETS.clear; this.seed = 1;
    this.t = 0; this.range = Infinity; this.shelter = 0; this.bodyShelter = 0; this.viewShelter = 0;
    this._sh = createShelterState(); this.flash = 0; this.q = 0; this.vmEnvK = 1;
    this.base = null; this.grid = null; this.tex = null; this.coverMs = 0;
    this.strikes = []; this.si = 0; this.thunders = [];
    const top = WEATHER.quality.ultra;
    this.precip = new Precipitation(game.scene, Math.ceil(Math.max(WEATHER.rainDrops, WEATHER.snowFlakes) * top), Math.ceil(WEATHER.splashes * top));
    this.drips = new RoofDrips(game.scene, this.precip);
    this.veil = makeVeil(game.scene);
    this.overcast = makeOvercastEnv(game.renderer, this.veil.night);
    this.lens = makeLens(game.vmScene);
    this.sound = new WeatherAudio(game.audio);
    // lightning fill light: always in the scene (intensity 0) so a flash never recompiles a shader
    this.flashLight = new THREE.HemisphereLight(0xdde4ff, 0x3c4048, 0);
    game.scene.add(this.flashLight);
    this.lampBase = game.M && game.M.lampOff ? game.M.lampOff.emissiveIntensity : 0;
    this.lights = new NightLights();
    this.atmos = new Atmosphere(game.scene);
    this.expBase = 1;
    this.rule = WEATHER.rules.clear;
    this.change = new WeatherChange(this); // weather that changes during a match (src/weather_change.js)
    this.roof = new RoofProbe();
    const M = game.M || {};
    for (const [k, wet, pud] of WEATHER.wetClass) setWetClass(M[k], wet, pud);
    // world-space night lights stay off the viewmodel, which has its own lights and coordinates
    if (game.vmScene) {
      game.vmScene.onBeforeRender = () => this.lights.mute(true);
      game.vmScene.onAfterRender = () => this.lights.mute(false);
    }
  }

  // ---------------------------------------------------------------- choosing
  // The weather of a new match from the menu choice (RANDOM resolved here, with a fresh seed).
  // wc: whether it changes during the match (src/weather_change_plan.js withChange: the host's setting, the map)
  pick() {
    const s = this.game.settings;
    return withChange(pickWeather(s.weather || 'clear', (Math.random() * 4294967296) >>> 0), s, s.map);
  }
  // Start a match: the host's resolved weather ({ wx, ws, wc, wt } on a LAN match) or a fresh local pick.
  begin(mp) {
    const w = mp && PRESETS[mp.wx] ? { wx: mp.wx, ws: mp.ws >>> 0, wc: cleanWc(mp.wc), wt: mp.wt } : this.pick();
    this.set(w.wx, w.ws);
    this.change.start(w);
    return w;
  }
  // Menu preview of a choice (RANDOM shows one of the pool).
  preview(choice) { this.set(resolveChoice(choice, Math.random), (Math.random() * 4294967296) >>> 0); }
  set(key, seed = 1) {
    this.key = PRESETS[key] ? key : 'clear';
    this.p = PRESETS[this.key];
    this.seed = seed >>> 0;
    this.change.stop();
    this.t = 0; this.si = 0; this.thunders.length = 0;
    this.strikes = this.p.lightning ? lightningSchedule(this.seed, 0, 1800) : [];
    this.apply();
  }

  // ---------------------------------------------------------------- AI hooks
  visDist(d) { return perceivedDist(d, this.range); }
  hearMul(loudness) { return hearMulRule(this.rule, loudness); }

  // ---------------------------------------------------------------- map / grade
  // Called after the sky has been applied for a newly loaded map: remember its grade, build the cover map.
  onMap() {
    const g = this.game, L = g.lighting, sc = g.scene;
    // sky.js owns the photo environment render target.
    this.base = {
      envTex: sc.environment,
      sunI: L.sun.intensity, sunC: L.sun.color.clone(), shadow: L.sun.shadow.intensity, env: sc.environmentIntensity,
      exp: g.renderer.toneMappingExposure, fogC: sc.fog.color.clone(), fogD: sc.fog.density, grade: L.grade.clone(),
    };
    this._buildCover();
    this._sh.key = '';
    const ph = g.physics;
    // lowest floor around a lamp head (a mast's head sits right over its own pole)
    const floor = (x, y, z) => Math.min(...[[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].map(([ox, oz]) => ph.groundY(x + ox, y, z + oz)));
    if (g.world && g.M) this.lights.onMap(g.world, g.M.lampOff, floor);
    const reg = g.world && g.world.userData.destruct;
    this.drips.onMap(reg?.drips || [], ph);
    this.atmos.onMap(g.mapKey, g.map.bounds, reg ? reg.smokes : []); // dust, smoke, litter, birds (src/weather_atmos.js)
    this.atmos.setQuality(g.qualityLevel || 'high');
    this.apply();
    this.change.warm(); // links the changing sky light's programs at load, never in play
    if (this.change.active) this.change.frame(0);
  }

  _buildCover() {
    const g = this.game, t0 = performance.now();
    const grid = buildCover(g.map.bounds, g.physics.solids, WEATHER.coverCell, WEATHER.coverMargin);
    const top = renderTopDown(g.renderer, g.world, grid);
    if (top) mergeMax(grid, top);
    this.gpuCover = !!top;
    if (this.tex) this.tex.dispose();
    const tex = new THREE.DataTexture(grid.h, grid.nx, grid.nz, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    setCoverTexture(tex, grid.x0, grid.z0, grid.nx * grid.cell, grid.nz * grid.cell);
    this.grid = grid; this.tex = tex;
    this.coverMs = performance.now() - t0;
  }

  // Build the most common transition with the same horizon as apply(). The
  // baker owns a single target, so never replace an active overcast sky.
  prepareRain() {
    const b = this.base, p = PRESETS.rain;
    if (!b || this.p.veil?.a1 >= 1) return;
    const l = FOG_REF / Math.max(1e-3, this.game.lighting.daylight?.overcastExp || b.exp);
    _c.setRGB(l * p.fogTint[0], l * p.fogTint[1], l * p.fogTint[2]);
    _c2.copy(b.fogC).lerp(_c, p.fogMix).multiplyScalar(p.fogBright);
    this.overcast.build(p.veil, _c2, _c.copy(_c2).multiplyScalar(0.3));
  }

  // a preset key as this map shows it: a map look's own CLEAR, a city map's warmer night haze
  resolve(key) {
    const m = this.game.mapKey;
    const mapClear = m === 'pier' ? pierClear : m === 'hkcentral' ? afterRain : null;
    const mapNight = key === 'night' && NIGHT_MAP_PRESET[m];
    return mapClear && key === 'clear' ? mapClear : mapNight ? { ...PRESETS.night, ...mapNight } : PRESETS[key];
  }

  apply() {
    if (!this.base) return;
    const g = this.game, p = this.resolve(this.key);
    this.rule = WEATHER.rules[this.key] || WEATHER.rules.clear;
    setWindPreset(this.key); // swaying plants, flags, dust and smoke (src/weather_wind.js)
    this.look(p, null);
    // Preserve duel perception distances when the Pier art direction thickens only the visible haze.
    this.range = visionRange(this.key, p.fog ?? g.lighting.sightFog ?? g.scene.fog.density);
  }

  // the fog colour preset p gives this map: toward the reference horizon level in the preset's tint
  weatheredFog(p) {
    const b = this.base, L = this.game.lighting;
    const l = FOG_REF / Math.max(1e-3, L.daylight?.overcastExp || b.exp); // overcastExp: a metered map states the exposure its overcast is authored for
    _c.setRGB(l * p.fogTint[0], l * p.fogTint[1], l * p.fogTint[2]);
    return _c2.copy(b.fogC).lerp(_c, p.fogMix).multiplyScalar(p.fogBright);
  }

  // the look of preset p (a table preset, or a blend while the weather changes); env: sky light to use
  // instead of the preset's own (the changing sky, src/weather_change.js)
  look(p, env) {
    const b = this.base, g = this.game, L = g.lighting, sc = g.scene;
    this.p = p;
    L.sun.intensity = b.sunI * p.sun;
    L.sun.color.copy(b.sunC).multiply(_c.fromArray(p.sunTint));
    L.sun.shadow.intensity = b.shadow * p.shadow;
    sc.environmentIntensity = b.env * p.env;
    this.expBase = b.exp * p.exposure;
    g.renderer.toneMappingExposure = this.expBase * (1 + this._indoorExp() * this.shelter);
    const l = FOG_REF / Math.max(1e-3, L.daylight?.overcastExp || b.exp);
    sc.fog.color.copy(this.weatheredFog(p));
    sc.fog.density = p.fog === null ? b.fogD : p.fog;
    L.grade.set(b.grade.x * p.grade[0], b.grade.y * p.grade[1], b.grade.z * p.grade[2], b.grade.w * p.grade[3]);
    this.veil.configure(p.veil, sc.fog.color);
    // night sky: stars, moon where the moonlight (the preset's sun) comes from, the map's light pollution
    const night = !!(p.veil && p.veil.stars > 0);
    configureNight(this.veil.night, night, g.mapKey, L.sunDir.toArray(), 1 / Math.max(1e-3, this.expBase), g.qualityLevel);
    this.atmos.noBirds = night; // no gulls circling in the dark
    L.meterRefK = night ? NIGHT_METER_REF : 1; // src/exposure_meter.js: do not open the night back up to day level
    // overcast presets light the world from their own cloud dome instead of the photographed sky
    const overcast = p.veil && p.veil.a1 >= 1;
    const nk = night ? `${g.mapKey}:${L.sunDir.toArray().join()}:${this.expBase}` : '';
    sc.environment = env || (overcast ? this.overcast.build(p.veil, sc.fog.color, _c.copy(sc.fog.color).multiplyScalar(0.3), nk) : b.envTex);
    // cloud light is already at the common level; the photo sky keeps the map's own fill
    this.vmEnvK = p.env;
    if (overcast || env) sc.environmentIntensity = env ? b.env * p.env + (p.env - b.env * p.env) * Math.min(1, p.veil ? p.veil.a1 : 0) : p.env;
    this.veil.u.uFlashCol.value.setRGB(l * 2.2, l * 2.3, l * 2.6); // l: reference horizon level
    this.flashLight.color.setRGB(0.86, 0.9, 1);
    this.flashLight.groundColor.setRGB(0.22, 0.24, 0.28);
    this.setWet(p.wet);
    WX_UNIFORMS.wxSnow.value = p.snow;
    this.q = tierValue(WEATHER.quality, g.qualityLevel, FX_TABLET.atmos, false);
    WX_UNIFORMS.wxRain.value = Object.hasOwn(ATMOS.maps, g.mapKey) && p.precip?.kind === 'rain' ? p.precip.density : 0;
    this.drips.configure(!!WX_UNIFORMS.wxRain.value, this.q);
    this.atmos.setQuality(g.qualityLevel);
    this.precip.configure(p.precip, this._counts());
    if (g.M && g.M.lampOff) g.M.lampOff.emissiveIntensity = this.lampBase * p.lamps;
    if (g.vmScene) g.vmScene.environment = sc.environment;
  }

  // surface wetness 0..1 (the change lets the ground dry slower than the rain stops)
  setWet(wet) {
    WX_UNIFORMS.wxWet.value = wet;
    pierDamp.value = Math.max(this.game.mapKey === 'pier' ? 1 : 0, wet || 0);
    if (this.p.wet !== wet) this.p = { ...this.p, wet };
  }

  _counts() {
    const pr = this.p.precip;
    if (!pr) return [0, 0];
    const k = pr.density * this.q;
    return [Math.round((pr.kind === 'snow' ? WEATHER.snowFlakes : WEATHER.rainDrops) * k), Math.round(WEATHER.splashes * k)];
  }

  // ---------------------------------------------------------------- per frame (after main.js lit the viewmodel)
  frame(dt) {
    if (!this.base) return;
    this.t += dt;
    this.change.frame(dt); // a weather change in progress re-blends the look and sets t to the shared clock
    const g = this.game, p = this.p;
    this.windSpeed = updateWind(dt);
    const time = this.t % TIME_WRAP;
    WX_UNIFORMS.wxTime.value = time;
    const q = tierValue(WEATHER.quality, g.qualityLevel, FX_TABLET.atmos, false);
    if (q !== this.q) { this.q = q; this.drips.configure(!!WX_UNIFORMS.wxRain.value, q); this.precip.setCounts(...this._counts()); this.atmos.setQuality(g.qualityLevel); }
    const inMatch = g._inMatch();
    const drone = inMatch && !!(g.specials && g.specials.feedActive && g.specials.feedActive() && !g.specials._holdCam);
    const spec = inMatch && !drone && !!(g.spectate && g.spectate.active);
    // the kill replay (src/killcam_play.js) shows the killer's view: cover and eye adaptation follow its camera,
    // not the dead player's body (a body fallen against a wall would light the replay as if indoors)
    const kc = inMatch && g.killcam && g.killcam.play;
    if (kc) _kc.set(kc.cam.x, kc.cam.y, kc.cam.z);
    const camKey = !inMatch ? 'menu' : kc ? 'replay' : drone ? 'drone' : spec ? 'spectate:' + (g.spectate.target || 0) : 'player';
    const bodyEye = kc ? _kc : inMatch ? g.player.eyePos(_e) : g.camera.position;
    const viewPos = kc ? _kc : (drone || spec || !inMatch) ? g.camera.position : bodyEye;
    const bodyT = this.grid ? shelter(this.grid, bodyEye.x, bodyEye.y, bodyEye.z) : 0;
    const viewT = (viewPos === bodyEye) ? bodyT : (this.grid ? shelter(this.grid, viewPos.x, viewPos.y, viewPos.z) : 0);
    stepShelter(this._sh, dt, bodyT, viewT, camKey);
    this.bodyShelter = this._sh.body;
    this.viewShelter = this._sh.view;
    const realistic = isRealistic(g);
    this.shelter = realistic ? this.viewShelter : this.bodyShelter;
    const lightEye = realistic ? viewPos : bodyEye;
    const gust = 0.5 + 0.5 * Math.sin(this.t * 0.31) * Math.sin(this.t * 0.117 + 1.3);
    // eye adaptation: under cover the exposure lifts (as fast as `shelter` follows the eye, ~0.5 s)
    g.renderer.toneMappingExposure = this.expBase * (1 + this._indoorExp() * this.shelter);
    this._lightning();
    this.lights.update(dt, lightEye, p, q);
    const pr = p.precip;
    const px = 2 * Math.tan(THREE.MathUtils.degToRad(g.camera.fov) / 2) / Math.max(1, window.innerHeight);
    if (pr) {
      const wl = Math.hypot(pr.wind[0], pr.wind[1]) || 1, w = 1 + (pr.gust / wl) * (gust - 0.5) * 2;
      _c.copy(g.scene.fog.color).multiplyScalar(1 + this.flash * 3);
      this.precip.update(time, g.camera.position, pr.wind[0] * w, pr.wind[1] * w, g.scene.fog.density, _c, px, dt);
    }
    // atmosphere: the sun as the map's own sun scaled by the preset, the haze in the fog colour
    const sunK = this.base ? Math.min(1.5, g.lighting.sun.intensity / Math.max(1e-3, this.base.sunI)) : 1;
    this.atmos.update(dt, time, g.camera.position, this.windSpeed, p.wet, this.shelter, g.lighting.sunDir,
      _c.copy(g.lighting.sun.color).multiplyScalar(sunK), _c2.copy(g.scene.fog.color), g.scene.fog.density, px);
    this.veil.u.uTime.value = time;
    this.veil.night.uCheap.value = NIGHT_SKY.cheapTiers.includes(g.qualityLevel) ? 1 : 0;
    this.veil.u.uFlash.value = this.flash;
    this._viewmodel();
    this._lens(inMatch, time);
    if (g.audio.ctx) {
      const metal = this.roof.update(dt, this.grid, g.physics, bodyEye, this.shelter);
      if (inMatch && !g.paused) this.sound.update(p.audio.rain, p.audio.wind, this.shelter, gust, metal);
      else this.sound.silence();
    }
  }

  _lightning() {
    const s = this.strikes, t = this.t;
    while (this.si < s.length && s[this.si].t + 1 < t) this.si++;
    let f = 0;
    const lk = this.p.lightK ?? (this.p.lightning ? 1 : 0); // a storm coming or going: its share of the flashes
    const on = lk >= WX_CHANGE.lightningMin;
    for (let i = this.si; i < s.length && s[i].t <= t; i++) {
      if (on) f = Math.max(f, flashAt(s[i], t) * (1 - 0.45 * this._dist(s[i])) * lk);
      if (!s[i].heard) { s[i].heard = true; if (on) this.thunders.push({ t: s[i].t + s[i].thunder, d: this._dist(s[i]) }); }
    }
    for (let i = this.thunders.length - 1; i >= 0; i--) {
      if (this.thunders[i].t > t) continue;
      const th = this.thunders[i];
      this.thunders.splice(i, 1);
      if (this.game._inMatch() && !this.game.paused) this.sound.thunder(th.d, 1 - 0.7 * this.shelter);
    }
    this.flash = f * motionLightningFlashMul(this.game?.settings);
    this.flashLight.intensity = this.base ? this.base.sunI * (this.p.ambient + this._indoor('amb') * this.shelter + this.flash * 0.12) : 0;
  }

  _indoor(k) { return this.p.indoor ? this.p.indoor[k] : 0; }
  // the shelter's exposure lift stands down while the image meter adapts (src/exposure_meter.js): one system, not two
  _indoorExp() { return this.game.post?.metering ? 0 : this._indoor('exp'); }

  _dist(strike) { const L = WEATHER.lightning; return (strike.thunder - L.thunder[0]) / (L.thunder[1] - L.thunder[0]); }

  _viewmodel() {
    const g = this.game, p = this.p;
    if (!g.vmSun) return;
    g.vmSun.color.copy(g.lighting.sun.color);
    g.vmSun.intensity *= p.sun;
    // the weapon's sky fill follows how bright the weathered sky is compared with the map's own
    const skyK = Math.min(1.2, lum(g.scene.fog.color) / Math.max(1e-4, lum(this.base.fogC)));
    g.vmHemi.intensity = Math.max(g.vmHemi.intensity * skyK, p.vmFill || 0) + this.flash * 0.8;
    g.vmScene.environmentIntensity *= this.vmEnvK;
  }

  _lens(inMatch, time) {
    const g = this.game, p = this.p, u = this.lens.u;
    const on = inMatch && !!p.lens && g.settings.lensFx !== false && this.shelter < 0.99;
    this.lens.quad.visible = on;
    if (!on) return;
    const rt = g.post && g.post.composer.renderTarget1;
    if (rt) u.uRes.value.set(rt.width, rt.height);
    u.uTime.value = time;
    u.uRain.value = p.lens === 'rain' ? (1 - this.shelter) * (p.lensK ?? 1) : 0;
    u.uFrost.value = p.lens === 'frost' ? 1 - this.shelter : 0;
    u.uTint.value.copy(g.scene.fog.color).multiplyScalar(1.6);
  }
}
