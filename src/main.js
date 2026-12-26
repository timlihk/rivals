import { HEART } from './config_gunfeel.js';
import { normalCells } from './render_normal_cells.js';
import { matchRunning } from './net_phase.js';
import { showLockHint, escPauses } from './lock_hint.js';
import { batchStaticPasses } from './render_static_batches.js';
import { orderWires } from './thin_wire.js';
import { installPrepasses } from './render_prepass.js';
import { buildCones } from './loose_cones.js';
// Game orchestration: boot, match / round flow, rendering.
import { attachAssist } from './touch_assist.js';
import * as THREE from 'three';
import { makeTextures, makeDecalTextures, makeSpriteTextures, setAnisotropy } from './textures.js';
import { updateDaylightAir } from './pier_air.js';
import { applyBridgeTier } from './bridge_tier.js';
import { orientViewEnvironment } from './gun_light.js';
import { updateNamwaiAir, namwaiPlanar, namwaiMirrorHeight, prepareLookTier } from './namwai_fx.js';
import { worldMirrors } from './pier_mirrors.js';
import { soldierSurfaces } from './soldier_surfaces.js';
import { centralStage } from './hk_frame.js';
import { parkRuntime } from './oceanpark_runtime.js';
import { makeMaterials } from './materials.js';
import { setSurfaceWaterY } from './surface_detail.js';
import { SURFACE } from './config_surface.js';
import { contactBlobs } from './contact_blobs.js';
import { createMenuScene } from './asset_menu.js';
import { startGeoWorkers } from './geo_worker_host.js';
import { embeddedBlob } from './asset_embed.js';
import { finishPropPreviews } from './asset_prop_preview.js';
import { activatePropFiles, prepareMapAssets, waitForMap } from './asset_loading.js';
import { texturesOf, releaseWorldTextures } from './texture_release.js';
import { makeModelMaterials } from './models.js';
import { Grenades } from './grenades.js';
import { Projectiles } from './projectiles.js';
import { VaporTrails } from './fx_heavy.js';
import { Gadgets } from './gadgets.js';
import { WorldBuilder } from './geo.js';
import { MAPS, mapKey } from './maps.js';
import { readSettings, taaFromParams } from './settings_load.js';
import { defaultFov } from './view_fov.js';
import { setupLighting } from './sky.js';
import { createPost } from './post.js';
import { createGI } from './render_gi.js';
import { warmScene } from './load_warm.js';
import { installPerfReport } from './perf_report.js';
import { runBench } from './render_bench.js';
import { prepareMatch, PREP_CAPS, createLoadingGate } from './match_prep.js';
import { FAST_DEPLOY } from './config_prep.js';
import { remainingCountdownMs, flushDeferredPrep } from './countdown_prep.js';
import { START_BAR, prepShare } from './load_progress.js';
import { presentBehindVeil, finishLoading } from './start_present.js';
import { applyQualityLive } from './quality_live.js';
import { pickWeather } from './weather_presets.js';
import { wireChange, withChange } from './weather_change_plan.js';
import { RENDER, photoAnisotropy } from './config_render.js';
import { perfStep, stuckStep, takeDeferredQuality, takeDeferredTier } from './quality_step.js';
import { showQualityNotice, hideQualityNotice } from './quality_notice.js';
import { createDeviceProfile } from './device_profile.js';
import { dropFocusIn } from './end_guard.js';
import { portraitPause } from './touch_rotate.js';
import { createScaleController, createFrameGate } from './render_scale.js';
import { createWorldScaleController } from './dynres_controller.js';
import { dynActive, probeBefore, afterDraw, worldResOn, makeGpuProbe } from './dynres_runtime.js';
import { targetFrameMs, dynResSetting } from './dynres_math.js';
import { DebugOverlay, debugInfo } from './hud_debug.js';
import { Physics } from './physics.js';
import { Nav } from './nav.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { Arsenal } from './weapons.js';
import { Specials } from './specials_play.js';
import { Streaks } from './streaks_play.js';
import { Pings } from './ping_play.js';
import { Ballistics } from './ballistics.js';
import { Bot } from './bot.js';
import { FX } from './fx.js';
import { AudioSys } from './audio.js';
import { HUD } from './hud.js';
import { startThumbs } from './hud_loadout.js';
import { Net } from './net.js';
import { NetSync } from './net_sync.js';

import { initPairing } from './lobby_pair.js';
import { held, recoveryMessage } from './lobby_recovery.js';
import { BUILD, LobbyPart } from './lobby.js';
import { NetGamePart } from './net_game.js';
import { DuelPart } from './mode_duel.js';
import { duelPickFrame, duelPickEnd } from './duel_pick.js';
import { CombatPart } from './hits.js';
import { RosterEntsPart } from './roster_ents.js';
import { mixTeam } from './team_parts.js';
import { Spectate } from './spectate.js';
import { Killcam } from './killcam_play.js';
import { Squad } from './bot_squad.js';
import { Roster } from './combatants.js';
import { mixin } from './mixin.js';
import { Seek } from './seek.js';
import { Weather } from './weather.js';
import { Destructibles } from './destruct.js';
import { buildWeatherRow, syncWeatherRow } from './weather_ui.js';
import { DIFFICULTY, RULES, damp } from './config.js';
import { rulesOf, setMatchRules, settingsRules, wireRules, STANDARD } from './rules.js';
import { wireDrone } from './drone_rules.js';
import { winsFor, wireWins, cleanWins } from './match_length.js';
import { MAGIC_MOUSE_HINT, MAGIC_MOUSE_HINT_MS } from './aim_toggle.js';
import { installFullscreen } from './fullscreen_ui.js';
import { installManifest } from './web_manifest.js';
import { cleanFullscreenMode } from './fullscreen.js';
import { checkNewBuild, VERSION_CHECK_MS } from './version_check.js';
import { hullFor } from './drone_world.js';
import { ACCESS_DEFAULTS, applyAccessSettings, normalizeAccessSetting, onAccessSettingApplied } from './access_settings.js';
import { t } from './menu_text.js';
import { askRestart, clearRestart } from './duel_restart.js';
import { installAwayResume, notePause } from './away_pause.js';
import { qualityName } from './text_data.js';
import { loadKeybinds, saveKeybinds } from './keybind_table.js';
import { loadKeyLayout } from './keybind_text.js';
import { Callouts } from './callouts.js';
import { VOICE_DEFAULTS } from './config_voice.js';
import { mountContextUi } from './context_slot_ui.js';

const $ = (id) => document.getElementById(id);
const FIRST_MAP = 'pier'; // a new profile's map: the smallest, where the two meet soonest (2026-12-26; 'hkcentral' before)
const DEFAULTS = { ...ACCESS_DEFAULTS, sens: 1, adsSens: 1, touchSens: 1, fov: defaultFov(screen.width, screen.height), vol: 0.7, quality: 'auto', aimMode: 'hold', invertY: false, voice: true, difficulty: 'easy', botArcade: false, primary: 'ar', map: FIRST_MAP, mode: 'solo', weather: 'clear', wxChange: 'auto', wxStartClear: false, lensFx: true, taa: true, dynRes: 'on', keepQuality: false, batterySaver: false, showFps: false, minimap: true, rules: 'standard', rulesFF: false, together: true, length: 'standard', ...VOICE_DEFAULTS, fullscreen: 'auto' };
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const paintFrame = () => new Promise((r) => requestAnimationFrame(ts => setTimeout(r, 0, ts)));

// What the browser measured for the download of this (single-file) page. A script cannot report
// progress before it starts, so the loading screen states the real download and then the decode stages.
function downloadFacts() {
  const n = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (!n || !n.encodedBodySize) return null;
  const mb = n.encodedBodySize / 1048576, secs = Math.max(0.01, (n.responseEnd - n.requestStart) / 1000);
  return { mb: +mb.toFixed(1), secs: +secs.toFixed(2), mbps: +(mb / secs).toFixed(1) };
}

class Game {
  constructor() {
    this.state = 'loading';
    this.paused = false;
    this.time = 0; this.realTime = 0; this.timeScale = 1;
    this.score = [0, 0]; this.round = 0; this.roundTime = RULES.roundTime;
    this.timers = [];
    this._timerPool = [];
    this.taken = 0;
    this.frames = 0;
    this.menuT = 0;
    this.vmSunK = 1;
    this.perf = { t: 0, n: 0, low: 0 };
    let saved = null;
    let storage = null;
    try { storage = localStorage; saved = storage.getItem('rivals.settings'); } catch (e) { /* storage denied: defaults stand */ }
    this.settings = readSettings(DEFAULTS, saved);
    this.keybinds = loadKeybinds(storage);
    loadKeyLayout().then((named) => { if (named) this.hud?.syncSettings?.(); }); // key names for AZERTY etc.
    this.settings.dynRes = dynResSetting(this.settings.dynRes); // 18g's saved 'auto' is off (src/dynres_math.js)
    const params = new URLSearchParams(location.search);
    this.params = params;
    this.noLock = params.has('nolock');
    this.manual = params.has('manual');
    this.botGun = params.get('botgun') || null; // force the AI's weapon (tests / screenshots)
    if (params.get('q')) this.settings.quality = params.get('q');
    this.settings.taa = taaFromParams(params); // TAA on High: on unless ?taa=off (no menu row; src/settings_load.js)
    // One device profile for every quality decision (src/device_profile.js): class, screen, pixel ratio
    // and - after the boot probe - an estimated GPU tier. ?touch forces the on-screen controls on a
    // desktop browser (layout check, practice).
    this.profile = createDeviceProfile(navigator, window);
    this.touchMode = params.has('touch') || (this.profile.touch && this.profile.coarse);
    this.settings.autoLean ??= this.touchMode;
    this.settings.autoVault ??= this.touchMode;
    this.settings.leanButtons ??= false;
    this.debug = params.has('debug');
    this.perfProbe = params.get('perf') === '1'; // ?perf=1: the GPU probe runs in every fight, for the readout
    this.autoQuality = this.settings.quality === 'auto';
    this.qualityLevel = this.autoQuality ? this.profile.preset : this.settings.quality;
    this.fpsCap = this.settings.batterySaver ? RENDER.fps.saver : RENDER.fps.cap;
    this.frameGate = createFrameGate(this.fpsCap);
    this.scaleCtl = createScaleController({ budgetMs: 1000 / this.fpsCap });
    this.worldCtl = createWorldScaleController({ targetMs: targetFrameMs(this.fpsCap) }); // desktop (src/config_dynres.js)
    this.contextLost = false; this._sinceDraw = 0; this._probeT = 0; this.drawn = 0; this.gpuProbe = null;
    this.timing = { script: performance.now(), menu: 0, match: 0 };
    this.debugInfo = (o) => debugInfo(this, o); // ?debug overlay and tools/ipad-probe.mjs read this
    this.net = new Net();
    this.roster = new Roster(); // who is in the fight: ids, teams, owners (combatants.js, hits.js)
    this.mp = null; this.mpId = 0; this._mpRemote = false; this._waitRound = false; this._netT = 0; this._pingT = 0; this.lastHurtInfo = null;
    this.net.on = (d, f) => recoveryMessage(this, d, f) || this._onNet(d, f);
    this.mode = 'duel'; this.squad = new Squad(this); // 'duel' | 'tdm' (mode_tdm.js); updates the other combatants
    this.net.onstatus = (s, info) => this._onNetStatus(s, info);
    this.net.matchLive = () => matchRunning(this); // the relay's seat hold: lobby or match (net_phase.js)
    this.netSync = new NetSync(this); // remote avatar interpolation, peer round trip, hit checks (net_sync.js)
    this.audio = new AudioSys();
    this.audio.game = this;
    this.audio.vol = this.settings.vol;
    this.audio.voice = this.settings.voice;
    this.hud = new HUD(this);
    this.callouts = new Callouts(this); // team voice callouts (src/callouts.js)
    this.seek = new Seek(this); // large-map compass pip and AI hint
    this.spectate = new Spectate(this); this.killcam = new Killcam(this); this.teamCtx = null; this.lobby = null; this.tdm = null; // team play (team_parts.js)
    this._frame = this._frame.bind(this);
  }

  setSetting(k, v) {
    if (k === 'map') v = mapKey(v); // a saved or linked map this build no longer has means pier
    if (k === 'fullscreen') v = cleanFullscreenMode(v);
    v = normalizeAccessSetting(this, k, v); // accessibility keys are cleaned and applied live (src/access_settings.js)
    this.settings[k] = v;
    onAccessSettingApplied(this, k);
    if (k === 'leanButtons' && this.input?.touch) this.input.setLeanButtons(v);
    if (k === 'vol') this.audio.setVolume(v);
    if (k === 'voice') this.audio.voice = v;
    if (k === 'mode' && v === 'solo') { this.net.close(); this.mp = null; this.hostOpts = null; }
    if (k === 'map' && this.ready && this.state === 'menu') this.selectMenuMap(v);
    if (k === 'quality') {
      this.autoQuality = v === 'auto';
      this.qualityLevel = this.autoQuality ? this.profile.preset : v;
      this.deferredQuality = null;
      this.loweredFrom = null; hideQualityNotice(); // the player's own pick stands again (src/quality_step.js stuckStep)
      this.perf.t = 0; this.perf.n = 0;
      if (this.state === 'menu') {
        this._pendingQuality = this.qualityLevel;
        if (this.ready) this.prefetchMap(this.assetJob?.map || this.settings.map);
      } else {
        if (this.assetJob) prepareMapAssets(this, this.assetJob.map);
        // a running match keeps its last frame while the new preset's programs link (src/quality_live.js); a page
        // that is stepped by hand, or one behind the loading screen, switches at once as before
        if (this.post && !this.manual && !this.deploying && this._paintFrame) applyQualityLive(this);
        else if (this.post) {
          this.post.setScale(1); this.scaleCtl.reset(1); this.worldCtl?.reset(1); this.post.setWorldScale?.(1); this.post.setQuality(this.qualityLevel);
          this._ensureNormalCells();
        }
      }
    }
    if (k === 'keepQuality' && v && (this.loweredFrom || this.deferredQuality) && !this.autoQuality) this.setSetting('quality', this.settings.quality); // his preset back, now
    if (k === 'dynRes' && dynResSetting(v) === 'off') { this.worldCtl?.reset(1); this.post?.setWorldScale?.(1); } // the world back at full size
    if (k === 'dynRes' || k === 'quality') this.post?.setWorldWanted?.(() => this._worldResOn()); // reserve / release its targets now
    if (k === 'batterySaver') {
      this.fpsCap = v ? RENDER.fps.saver : RENDER.fps.cap;
      this.scaleCtl = createScaleController({ budgetMs: 1000 / this.fpsCap }); // the budget follows the cap
      this.worldCtl?.setTarget(1000 / this.fpsCap); // targetFrameMs: the cap's interval (src/dynres_math.js)
      if (this.post) this.post.setScale(this.scaleCtl.scale);
      this.frameGate = createFrameGate(this.fpsCap);
      this._sinceDraw = 0;
      this._probeT = 0;
    }
    try { localStorage.setItem('rivals.settings', JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
    this.hud.syncSettings();
    syncWeatherRow(this);
  }

  setKeybinds(next) {
    if (!next || typeof next !== 'object') return;
    this.keybinds = next;
    try { saveKeybinds(localStorage, next); } catch (e) { /* ignore */ }
    this.input?.setBindings?.(next);
    this.hud?.syncSettings?.();
    this.hudTeam?.respawnView?.syncKeys?.();
  }

  _showMenuMapBg(show, map) {
    const el = $('menuMapBg');
    if (!el) return;
    if (!show) { el.classList.add('hidden'); return; }
    const key = mapKey(map || this.settings.map);
    if (el.dataset.map !== key) {
      const blob = embeddedBlob('menu/map_' + key + '.webp') || embeddedBlob('menu/map_pier.webp');
      if (blob) {
        if (this._menuMapBgUrl) URL.revokeObjectURL(this._menuMapBgUrl);
        this._menuMapBgUrl = URL.createObjectURL(blob);
        el.src = this._menuMapBgUrl;
        el.dataset.map = key;
      }
    }
    el.classList.remove('hidden');
  }

  selectMenuMap(map) {
    map = mapKey(map); // an old saved or linked id selects the arena that replaced it
    this.map = MAPS[map];
    if (this.menuScene) this.menuScene.setMap?.(map);
    else if (this.state === 'menu') this._showMenuMapBg(map !== this.mapKey, map);
    return this.prefetchMap(map);
  }

  previewMap(map) {
    return this.selectMenuMap(map);
  }

  // (re)build the arena: geometry, colliders, navigation and sky preset
  loadMap(name) {
    const key = mapKey(name);
    if (!this.M) return this.ensureArena(key);
    prepareMapAssets(this, key);
    const m = MAPS[key];
    const SH = SURFACE.shoreline;
    setSurfaceWaterY(key === 'port' ? SH.portWaterY : key === 'bridge' ? SH.bridgeWaterY : -1e4);
    const previousLight = this.lighting.daylight;
    const previousLook = this.lighting.lookCfg;
    const previousCentral = !!this.centralStage;
    this.pierMirrors?.dispose();
    this.centralStage?.dispose();
    this.parkLook?.dispose();
    const oldTextures = texturesOf([this.world]);
    if (this.world) {
      this.scene.remove(this.world);
      this.world.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } });
    }
    activatePropFiles(this);
    const wb = new WorldBuilder();
    wb.cones = [];
    m.build(wb, this.M, this.D);
    this.droneHull = hullFor(wb, m, this.M); // drone-only collision for drawn shapes with no box (src/drone_hull.js)
    this.world = wb.build();
    this.pendingStaticBatches = key === 'town' || key === 'namwai' || key === 'hkcentral';
    this.looseCones = buildCones(wb, this.M);
    finishPropPreviews(this.world);
    { const patches = contactBlobs(wb.colliders); if (patches) this.world.add(patches); }
    this.scene.add(this.world);
    releaseWorldTextures(this, oldTextures); // the old world's own textures leave the GPU (texture_release.js)
    this.map = m; this.mapKey = key;
    this.post?.setWorldMap?.(key); // the world upscale's per-map sharpen (src/config_dynres.js UPSCALE.byMap)
    this.vmScene.environmentRotation.set(0,0,0);
    this.builtWithProps = this.assetJob.settled;
    this.physics = new Physics(wb.colliders);
    this.nav = new Nav(this.physics, m.bounds, 0.5, m.nav);
    if (this.fx) this.fx.physics = this.physics;
    if (this.destruct) this.destruct.onMap(); // breakable glass, props and car parts (src/destruct.js)
    this.lighting.apply(m.env, m.bounds, key);
    this.pierMirrors = this.lighting.daylight ? worldMirrors(this) : this.lighting.village && namwaiPlanar(this.qualityLevel, key) ? worldMirrors(this, namwaiMirrorHeight) : null;
    this.centralStage = key === 'hkcentral' ? centralStage(this) : null;
    this.parkLook = key === 'oceanpark' ? parkRuntime(this) : null;
    if (this.weather) this.weather.onMap(); // re-grade for the weather, rebuild the rain-cover map
    this.nav?.markWater?.(this.fx?.water, key, this.weather?.grid);
    if (this.gi) this.gi.bake(this); // baked indirect light (src/render_gi.js)
    if (this.pendingStaticBatches) {
      batchStaticPasses(this.world, key === 'town', key === 'town' ? this.lighting.sunDir.toArray() : null);
      this.pendingStaticBatches = false;
    }
    this._ensureNormalCells();
    orderWires(this.world); // thin wires blend last (src/thin_wire.js)
    installPrepasses(this.world); // depth-only twins of the dearest world shaders (src/render_prepass.js)
    if (this.post && (previousLight !== this.lighting.daylight || previousLook !== this.lighting.lookCfg || previousCentral !== !!this.centralStage)) this.post.setQuality(this.qualityLevel);
    else if (this.post) this.post.prewarm(); // compile while the load is still the thing on screen
    this.vmScene.environment = this.scene.environment;
    this.hud?.minimap?.onMap();
    this.onAssetMapChanged?.();
  }
  async loadMapAsync(name, onStep, opts = {}) {
    const key = mapKey(name);
    if (!this.M) return this.ensureArenaAsync(key, onStep);
    prepareMapAssets(this, key);
    const m = MAPS[key];
    const SH = SURFACE.shoreline;
    setSurfaceWaterY(key === 'port' ? SH.portWaterY : key === 'bridge' ? SH.bridgeWaterY : -1e4);
    const previousLight = this.lighting.daylight;
    const previousLook = this.lighting.lookCfg;
    const previousCentral = !!this.centralStage;
    onStep?.(0.05, 'Building arena geometry');
    await paintFrame();
    this.pierMirrors?.dispose();
    this.centralStage?.dispose();
    this.parkLook?.dispose();
    const oldTextures = texturesOf([this.world]);
    if (this.world) {
      this.scene.remove(this.world);
      this.world.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } });
    }
    activatePropFiles(this);
    const wb = new WorldBuilder();
    wb.cones = [];
    m.build(wb, this.M, this.D);
    this.droneHull = hullFor(wb, m, this.M); // drone-only collision for drawn shapes with no box (src/drone_hull.js)
    onStep?.(0.25, 'Merging arena geometry');
    await paintFrame();
    this.world = await wb.buildAsync((f) => onStep?.(0.25 + f * 0.35, 'Merging arena geometry'), 28);
    this.pendingStaticBatches = key === 'town' || key === 'namwai' || key === 'hkcentral';
    this.looseCones = buildCones(wb, this.M);
    finishPropPreviews(this.world);
    { const patches = contactBlobs(wb.colliders); if (patches) this.world.add(patches); }
    this.scene.add(this.world);
    releaseWorldTextures(this, oldTextures);
    this.map = m; this.mapKey = key;
    this.post?.setWorldMap?.(key); // the world upscale's per-map sharpen (src/config_dynres.js UPSCALE.byMap)
    this.vmScene.environmentRotation.set(0, 0, 0);
    this.builtWithProps = this.assetJob.settled;

    onStep?.(0.65, 'Building collision & navigation');
    await paintFrame();
    this.physics = new Physics(wb.colliders);
    this.nav = new Nav(this.physics, m.bounds, 0.5, m.nav);
    if (this.fx) this.fx.physics = this.physics;
    if (this.destruct) this.destruct.onMap();

    onStep?.(0.8, 'Lighting arena');
    await paintFrame();
    this.lighting.apply(m.env, m.bounds, key);
    this.pierMirrors = this.lighting.daylight ? worldMirrors(this) : this.lighting.village && namwaiPlanar(this.qualityLevel, key) ? worldMirrors(this, namwaiMirrorHeight) : null;
    this.centralStage = key === 'hkcentral' ? centralStage(this) : null;
    this.parkLook = key === 'oceanpark' ? parkRuntime(this) : null;
    if (this.weather) this.weather.onMap();
    this.nav?.markWater?.(this.fx?.water, key, this.weather?.grid);
    if (this.gi) this.gi.bake(this);

    if (this.pendingStaticBatches) {
      onStep?.(0.9, 'Preparing graphics');
      await paintFrame();
      batchStaticPasses(this.world, key === 'town', key === 'town' ? this.lighting.sunDir.toArray() : null);
      this.pendingStaticBatches = false;
    }
    this._ensureNormalCells();
    orderWires(this.world); // thin wires blend last (src/thin_wire.js)
    installPrepasses(this.world); // depth-only twins of the dearest world shaders (src/render_prepass.js)
    if (this.post && (previousLight !== this.lighting.daylight || previousLook !== this.lighting.lookCfg || previousCentral !== !!this.centralStage)) {
      this.post.setQuality(this.qualityLevel, { prewarm: !opts.deferPrewarm });
    } else if (this.post && !opts.deferPrewarm) {
      this.post.prewarm();
    }
    this.vmScene.environment = this.scene.environment;
    this.hud?.minimap?.onMap();
    this.onAssetMapChanged?.();
    onStep?.(1, 'Arena built');
  }
  _ensureNormalCells() {
    if (this.mapKey === 'hkcentral' && this.post?.gtao?.enabled && this.world && !this.world.userData.showNormalCells) {
      this.world.userData.showNormalCells = normalCells(this.world);
    }
  }

  _menuPose() {
    const m = this.map, sh = m.show || [4, 10, 2.4];
    this.bot.reset(sh[0], 0, sh[1], sh[2], DIFFICULTY[this.settings.difficulty]);
    const pk = m.park || [-28, 0, -Math.PI / 2]; // [x, z, yaw] where the idle player waits behind the menu
    this.player.reset(pk[0], 0, pk[1], pk[2]);
  }

  later(delay, fn, data) {
    const t = this._timerPool.pop() || { t: 0, fn: null, data: null };
    t.t = this.time + delay; t.fn = fn; t.data = data;
    this.timers.push(t);
  }
  // Drop every pending timer without running it (round start). The record goes back to the pool.
  _releaseTimers() {
    const list = this.timers, pool = this._timerPool;
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i];
      t.fn = null; t.data = null;
      pool.push(t);
    }
    list.length = 0;
  }

  async init() {
    const canvas = $('game');
    this.timing.download = downloadFacts();
    this.hud.loading(0.05, this.timing.download ? `Downloaded ${this.timing.download.mb} MB in ${this.timing.download.secs} s` : 'Starting renderer');
    await nextFrame();
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer = renderer;
    this.gpuProbe = makeGpuProbe(this.profile.cls, renderer.getContext());
    // Per-frame totals for the ?debug overlay: renderer.info resets on every render call, so reading it
    // after a frame would only show the last pass.
    this.frameCalls = 0; this.frameTris = 0;
    const draw = renderer.render.bind(renderer);
    renderer.render = (s, c) => { draw(s, c); this.frameCalls += renderer.info.render.calls; this.frameTris += renderer.info.render.triangles; };
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.6;
    // Anisotropy of the procedural textures at boot; the photo slots take theirs from the same
    // preset when the arena's assets are prepared (assets_env.js, assets_props.js). A mid-match
    // step-down does not touch either (src/quality_step.js).
    setAnisotropy(photoAnisotropy(this.qualityLevel, renderer.capabilities.getMaxAnisotropy()));

    globalThis.__RIVALS_ATTACH_PACKS__?.(this);
    this.map = MAPS[mapKey(this.settings.map)];
    this.menuScene = await createMenuScene(renderer, mapKey(this.settings.map));
    startGeoWorkers(); // the weapons' hand fits and AO bake run on these during the first match's build
    this.scene = this.menuScene.scene;
    this.camera = this.menuScene.camera;
    buildWeatherRow(this);
    this.player = new Player(this);
    this.input = new Input(canvas);
    this.input.setBindings(this.keybinds);
    this.input.setDesktopProfile(!this.touchMode && this.profile.cls === 'desktop');
    applyAccessSettings(this);
    this.input.onMagicMouseHint = () => this.hud.toast(MAGIC_MOUSE_HINT, MAGIC_MOUSE_HINT_MS);
    // Touch drag gain precedes the shared mouse / touch focal-length scale in Player.
    this.input.lookContext = () => ({ sens: this.settings.touchSens });
    if (this.touchMode) {
      this.input.setupTouch($('touch'));
      if (this.settings.leanButtons) this.input.setLeanButtons(true);
      this.input.onPause = () => this.pause();
      document.body.classList.add('touch');
      this.noLock = true;
    }
    mountContextUi(this.input); // the context action slot: touch button + keyboard hint
    this.input.onLockChange = (locked) => this._onLock(locked);
    this.input.onLockRefused = () => showLockHint(this);
    window.addEventListener('keydown', (e) => { if (escPauses(this, e)) this.pause(); }); // Esc with the mouse free (src/lock_hint.js)
    this.fullscreen = installFullscreen(this); // src/fullscreen_ui.js: Auto entry on start / resume, the toggles
    canvas.addEventListener('click', () => { if (this._inMatch() && !this.input.locked && !this._pickCardUp()) this.input.lock(); });
    window.addEventListener('resize', () => { this.resize(); this.hud?.syncFov?.(); portraitPause(this, window.innerWidth, window.innerHeight); });
    document.addEventListener('visibilitychange', () => this._onVisibility()); // lobby_net.js
    installAwayResume(this); // back from another tab or window in an online match: the pause card closes (src/away_pause.js)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.last = performance.now(); this.frameGate.reset(); } });
    // iOS drops the GL context when the tab is backgrounded: stop drawing, then rebuild what lives on
    // the GPU and return to the menu instead of showing a black screen
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.contextLost = true; this.gpuProbe?.reset(); this.hud.toast('Graphics were reset - restoring', 4000); });
    canvas.addEventListener('webglcontextrestored', () => this._onContextRestored());
    document.addEventListener('gesturestart', (e) => e.preventDefault()); // no pinch zoom over the game
    this.resize();

    this.onPrefetchProgress = (job) => {
      const n = $('mapPrefetchNote');
      if (!n) return;
      if (job?.prefetchOnly && !job.noop && job.map === this.settings.map && !job.allSettled) {
        const pct = Math.round((job.prefetchFraction || 0) * 100);
        n.textContent = pct > 0 ? `Prefetching map assets… ${pct}%` : 'Prefetching map assets…';
      } else n.textContent = '';
    };
    this._paintFrame = paintFrame;
    this.hud?.keybindUi?.cancel?.();
    this.hud.show('menu', true);
    this.menuScene.draw(0);
    this.timing.menu = performance.now();
    if (this.debug) this.debugOverlay = new DebugOverlay(this);
    this.hud.loading(1, 'Ready');
    await nextFrame();
    this.hud.loadingDone();
    this.state = 'menu';
    this.last = performance.now();
    requestAnimationFrame(this._frame);
    initPairing(this);
    // "new version available": wire the Refresh button, check on load and on every return to the menu
    $('versionRefresh').addEventListener('click', () => location.reload());
    setInterval(() => checkNewBuild(this), VERSION_CHECK_MS);
    checkNewBuild(this);
    const room = this.params.has('join') ? null : this.params.get('room');
    if (room) { this.setSetting('mode', 'lan'); this.lanJoin(room); }
    if (!this.manual) {
      this.ready = true;
      // Fetch the selected map's packs while the player is in the menu: background prefetch only (decode
      // stays off the GPU until Deploy promotes the job), started after the first menu frame. Nothing in
      // the menu waits on it, and a map or quality change aborts it for the new selection.
      if (this.__packSession) requestAnimationFrame(() => {
        if (this.ready && this.state === 'menu' && this.__packSession && !this.assetJob) this.prefetchMap(this.settings.map);
      });
    }
  }

  async ensureArenaAsync(map, onStep) {
    map = mapKey(map);
    this._showMenuMapBg(false);
    if (this.post) {
      if (this.mapKey !== map || (!this.builtWithProps && this.assetJob?.settled)) {
        await this.loadMapAsync(map, onStep, { deferPrewarm: true });
      }
      return;
    }
    this._buildingArena = true;
    try {
      prepareMapAssets(this, map);
      onStep?.(0.05, 'Preparing scene');
      await paintFrame();
      this.menuScene?.dispose();
      this.menuScene = null;
      const renderer = this.renderer;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(this.settings.fov, 16 / 9, 0.07, 6000);
      this.camera.rotation.order = 'YXZ';
      this.vmScene = new THREE.Scene();
      this.vmCamera = new THREE.PerspectiveCamera(54, 16 / 9, 0.01, 12);
      this.lighting = setupLighting(this.scene, renderer, this.envAssets.skies, this.qualityLevel === 'low' || this.qualityLevel === 'tablet');
      this.gi = createGI(renderer);
      this.vmScene.environment = this.scene.environment;
      this.vmScene.environmentIntensity = 1.0;
      this.vmSun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.93, 0.82), 3.4);
      this.vmHemi = new THREE.HemisphereLight(0xcfdcff, 0x4a443c, 0.85);
      this.vmScene.add(this.vmSun); this.vmScene.add(this.vmSun.target); this.vmScene.add(this.vmHemi);
      this.lighting.linkViewmodel(this.vmSun, this.vmHemi);

      onStep?.(0.14, 'Creating arena materials');
      await paintFrame();
      this.T = makeTextures(this.envAssets.tex);
      this.D = makeDecalTextures();
      this.S = makeSpriteTextures();
      this.M = makeMaterials(this.T);
      this.MM = makeModelMaterials(this.T);
      this.fx = new FX(this.scene, this.S, this.D, null, this);
      this.ballistics = new Ballistics(this);
      this.nades = new Grenades(this);
      this.proj = new Projectiles(this);
      this.trails = new VaporTrails(this.scene);
      this.weather = new Weather(this);
      this.destruct = new Destructibles(this);

      await this.loadMapAsync(map, (f, lbl) => onStep?.(0.2 + f * 0.65, lbl), { deferPrewarm: true });
      this.weather.preview(this.settings.weather);

      onStep?.(0.88, 'Creating weapons & post');
      await paintFrame();
      this._deferHandFits = this.deploying;
      this.arsenal = new Arsenal(this);
      this._deferHandFits = false;
      if (this.touchMode) attachAssist(this, this.input, this.touchControls.p, this.touchControls.room);
      this.specials = new Specials(this);
      this.streaks = new Streaks(this);
      this.ping = this.ping || new Pings(this); // the team ping (src/ping_play.js)
      this.arsenal.setLoadout(this.settings.primary);
      await paintFrame();
      this.bot = new Bot(this);
      this.gadgets = new Gadgets(this);
      await paintFrame();
      this.post = createPost(renderer, this.scene, this.camera, this.vmScene, this.vmCamera, this.lighting);
      this.post.setWorldWanted?.(() => this._worldResOn()); this.post.setWorldMap?.(this.mapKey); // the dynamic world's targets are reserved while loading
      this.arsenal.picture.attach(this.post);
      this.post.setPropRoot(() => this.world);
      this.post.setProfile(this.profile);
      this.post.setQuality(this.qualityLevel, { prewarm: false });
      this._ensureNormalCells();
      this.post.ultra.onStep = (k) => this._ultraStep(k);
      this.resize();
      if (!this.deploying) this.toMenu(true);
      else {
        this.arsenal.root.visible = false;
        this._syncRoster();
        this._menuPose();
      }
      if (this.autoQuality && this.profile.cls === 'desktop') {
        this.bench = runBench(this);
        if (this.bench.pick === 'ultra') {
          this.qualityLevel = 'ultra';
          this.post.setQuality('ultra', { prewarm: false });
          this.hud.syncSettings();
        }
      }
      onStep?.(1, 'Arena ready');
    } finally {
      this._buildingArena = false;
    }
  }

  ensureArena(map) {
    map = mapKey(map); // an incoming start from an older build may still name the removed freight yard
    this._showMenuMapBg(false);
    if (this.post) {
      if (this.mapKey !== map || (!this.builtWithProps && this.assetJob?.settled)) this.loadMap(map);
      return;
    }
    this._buildingArena = true;
    try {
      prepareMapAssets(this, map);
      this.menuScene.dispose();
      this.menuScene = null;
      const renderer = this.renderer;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(this.settings.fov, 16 / 9, 0.07, 6000);
      this.camera.rotation.order = 'YXZ';
      this.vmScene = new THREE.Scene();
      this.vmCamera = new THREE.PerspectiveCamera(54, 16 / 9, 0.01, 12);
      this.lighting = setupLighting(this.scene, renderer, this.envAssets.skies, this.qualityLevel === 'low' || this.qualityLevel === 'tablet');
      this.gi = createGI(renderer);
      this.vmScene.environment = this.scene.environment;
      this.vmScene.environmentIntensity = 1.0;
      this.vmSun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.93, 0.82), 3.4);
      this.vmHemi = new THREE.HemisphereLight(0xcfdcff, 0x4a443c, 0.85);
      this.vmScene.add(this.vmSun); this.vmScene.add(this.vmSun.target); this.vmScene.add(this.vmHemi);
      this.lighting.linkViewmodel(this.vmSun, this.vmHemi);

      this.T = makeTextures(this.envAssets.tex);
      this.D = makeDecalTextures();
      this.S = makeSpriteTextures();
      this.M = makeMaterials(this.T);
      this.MM = makeModelMaterials(this.T);
      this.fx = new FX(this.scene, this.S, this.D, null, this);
      this.ballistics = new Ballistics(this);
      this.nades = new Grenades(this);
      this.proj = new Projectiles(this);
      this.trails = new VaporTrails(this.scene);
      this.weather = new Weather(this);
      this.destruct = new Destructibles(this);
      this.loadMap(map);
      this.weather.preview(this.settings.weather);
      warmScene(renderer, this.scene, this.camera); // the arena's programs compile while the weapons are built
      this.arsenal = new Arsenal(this);
      if (this.touchMode) attachAssist(this, this.input, this.touchControls.p, this.touchControls.room);
      this.specials = new Specials(this);
      this.streaks = new Streaks(this);
      this.ping = this.ping || new Pings(this); // the team ping (src/ping_play.js)
      this.arsenal.setLoadout(this.settings.primary);
      this.bot = new Bot(this);
      this.gadgets = new Gadgets(this);
      this.post = createPost(renderer, this.scene, this.camera, this.vmScene, this.vmCamera, this.lighting);
      this.post.setWorldWanted?.(() => this._worldResOn()); this.post.setWorldMap?.(this.mapKey); // the dynamic world's targets are reserved while loading
      this.arsenal.picture.attach(this.post);
      this.post.setPropRoot(() => this.world); // small static props only (src/render_propcull.js)
      this.post.setProfile(this.profile);
      this.post.setQuality(this.qualityLevel);
      this._ensureNormalCells();
      this.post.ultra.onStep = (k) => this._ultraStep(k); // ultra's frame-time step-down (render_ultra.js)
      this.resize();
      if (!this.deploying) this.toMenu(true);
      else {
        this.arsenal.root.visible = false;
        this._syncRoster();
        this._menuPose();
      }
      // desktop 'auto': a short GPU benchmark picks ultra when there is headroom (render_bench.js)
      if (this.autoQuality && this.profile.cls === 'desktop') {
        this.bench = runBench(this);
        if (this.bench.pick === 'ultra') { this.qualityLevel = 'ultra'; this.post.setQuality('ultra'); this.hud.syncSettings(); }
      }
    } finally {
      this._buildingArena = false;
    }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    // The HUD shares the renderer's CSS viewport. Polling innerWidth after a
    // DOM mutation can synchronously lay out an entire team scoreboard.
    this.viewWidth = w; this.viewHeight = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.vmCamera) { this.vmCamera.aspect = w / h; this.vmCamera.updateProjectionMatrix(); }
    this.post?.resize(w, h);
  }

  _inMatch() { return this.state === 'countdown' || this.state === 'live' || this.state === 'roundEnd'; }

  // the weapon card (dead in a team mode, between a duel's rounds) is up on desktop: the mouse is its own
  _pickCardUp() { return !this.input.touch && !this.noLock && !!this.hudTeam?.respawnView?.visible; }

  _onLock(locked) {
    const quiet = !locked && this.input.quietUnlock; // the respawn picker freed the mouse (src/respawn_keys.js)
    $('resumehint').classList.toggle('hidden', locked || quiet || !this._inMatch() || this.paused);
    if (!locked && !quiet && this._inMatch() && !this.paused && !this.noLock) this.pause();
  }

  pause() {
    if (this.paused || !this._inMatch()) return;
    this.paused = true;
    notePause(this); // src/away_pause.js: online, the card says the match runs on and closes when the player is back
    this.audio.silenceLoops();
    $('settingsPause').appendChild(this.hud.settingsEl);
    this.hud.show('pause', true);
    $('resumehint').classList.add('hidden'); // Esc frees the mouse first (_onLock showed the hint): not under the pause card
    dropFocusIn($('pause')); // the button pressed on the last pause is not armed for Space / Enter (src/end_guard.js)
    this.input.releaseAll();
    this.input.unlock();
    this.fullscreen?.sync?.(); // hide the in-match FULL SCREEN button behind the pause card
  }
  resume() {
    if (!this.paused) return;
    this.hud?.keybindUi?.cancel?.();
    this.paused = false;
    this.hud.show('pause', false);
    $('settingsHome').appendChild(this.hud.settingsEl);
    this.last = performance.now();
    if (this._pickCardUp()) this.input.quietUnlock = true; // the next life takes the pointer back (_tdmPickRelock)
    else this.input.lock();
    if (this.noLock) $('resumehint').classList.add('hidden');
    this.fullscreen?.sync?.(); // re-show the in-match FULL SCREEN button when still not full screen
  }

  toMenu(first) {
    this._duelPrepId = (this._duelPrepId || 0) + 1;
    this._duelPrepping = false;
    this._pendingDuelSync = null;
    this._pendingRound = null;
    this._resolveDuelWait?.();
    this._resolveDuelWait = null;
    this._duelGate?.abort('abort');
    this._duelGate = null;
    if (this.deploying) { this.deploying = false; this.hud.loadingDone(); }
    this.hud.endVeil?.(); // a veil held for steady frames goes with the match
    duelPickEnd(this, false);
    if (this.mp && this._inMatch()) this.net.send({ t: 'quit' });
    clearRestart(this);
    this.state = 'menu';
    this.matchRules = STANDARD; if (this.roster) this.roster.rules = STANDARD; // the menu world runs no match
    this.paused = false;
    this.timeScale = 1;
    this.audio.silenceLoops();
    this.hud?.keybindUi?.cancel?.();
    this.hud.show('menu', true);
    checkNewBuild(this); // a new version may have gone out while this page was in a match
    this.hud.show('hud', false);
    this.hud.show('pause', false);
    this.hud.show('end', false);
    this.hud.setScope(false);
    this.input?.releaseAll?.();
    this.input?.resetMagicMouseMatch?.();
    $('settingsHome').appendChild(this.hud.settingsEl);
    $('resumehint').classList.add('hidden');
    if (this.menuScene) return;
    this.arsenal.root.visible = false;
    this.input.setTouchVisible(false);
    this.hud.setFoe('SOLDIER');
    this.hud.setNet('');
    this._clearGrenades();
    this._clearProjectiles();
    this.ballistics.reset();
    this.trails.reset();
    this.fx.reset();
    this.destruct.reset();
    this._syncRoster();
    this._menuPose();
    this._showMenuMapBg(mapKey(this.settings?.map) !== this.mapKey, this.settings?.map);
    startThumbs(this);
    if (!first) this.input.unlock();
  }

  prefetchMap(map) { return prepareMapAssets(this, mapKey(map), { prefetchOnly: true }); }

  prepareMatch(opts) { return prepareMatch(this, opts); }

  async startMatch() {
    if (this.settings.mode !== 'lan' && !this.mp) {
      if (this.deploying) return;
      const map = this.settings.map;
      const w = this.weather ? this.weather.pick() : withChange(pickWeather(this.settings.weather || 'clear', (Math.random() * 4294967296) >>> 0), this.settings, this.settings.map);
      this._pendingWx = w;
      this.deploying = true;
      this._showMenuMapBg(false);
      this.input.lock();
      this.hud.loadingStart('Starting match');
      await paintFrame();
      this.audio.init();
      try {
        if (!this.deploying || this.mp || this.settings.mode === 'lan') return;
        await this.prepareMatch({
          map, weather: w.wx, weatherSeed: w.ws, primary: this.settings.primary,
          specials: !!settingsRules(this.settings).specials,
          countdownMs: this.manual ? 0 : RULES.countdown * 1000,
          onProgress: (f, text) => { if (this.deploying) this.hud.loading(prepShare(f), text); },
        });
        if (this.deploying && !this.mp && this.settings.mode !== 'lan') {
          this._preparedInStart = true;
          this.beginDuel(); // round 1 at its spawns; its intro and 3-2-1 wait for the overlay to go
          await presentBehindVeil(this);
          await finishLoading(this);
        }
      } finally {
        this._preparedInStart = false;
        this.assetProgress = null;
        this.deploying = false;
        this.hud.loadingDone();
        this._releaseRoundIntro(); // "Round 1" and the banner; the countdown runs from the next frame
      }
      return;
    }
    return this.beginDuel();
  }

  beginDuel() {
    if (this.settings.mode === 'lan' && !this.mp) { this.hud.toast(t('toast.hostFirst')); return; }
    const mp = this.mp;
    const remote = !!this._mpRemote;
    if (mp) {
      if (this.net.recovery.until || this.net.recovery.away.size) { this.hud.toast(t('toast.reconnect')); return; }
      if (!this.net.peer) { this.hud.toast(t('toast.hostFirst')); return; }
      // A guest whose host is on an older page (a different build stamp) must not start a map that
      // page still names. A missing stamp is left to the host-only check below.
      if (this._peerVer && this._peerVer !== BUILD) { this._verCheck(true); return; }
      if (!remote && mp.role === 'host' && this._peerVer !== BUILD) { this._startPending = this._peerVer === null; this._verCheck(true); return; }
      if (!remote) {
        if (mp.role === 'guest') { askRestart(this); return; } // src/duel_restart.js: asks the host, shows the answer
        mp.map = this.settings.map;
        mp.rp = settingsRules(this.settings).rp; // the host's rule preset goes with the start (src/rules.js)
        mp.wn = winsFor(this.settings.length); // and the match length (src/match_length.js: wn only when Quick)
        mp.noAssist = this.settings.hostNoAssist === true;
        mp.drone = this.settings.drone; // and the drone rule (src/drone_rules.js)
        const w = this.weather ? this.weather.pick() : withChange(pickWeather(this.settings.weather || 'clear', (Math.random() * 4294967296) >>> 0), this.settings, this.settings.map);
        Object.assign(mp, w, { wt: Math.round(this.net.serverNow()) }); // weather (RANDOM resolved), seed, change mode + its clock start
        this.mpId++;
        this._duelGate?.abort('restart');
        const gate = (this._duelGate = createLoadingGate({ expectedIds: ['peer'], capMs: PREP_CAPS.gateMs }));
        this.net.send({ t: 'start', id: this.mpId, map: mp.map, wx: mp.wx, ws: mp.ws, ...wireChange(mp), ...wireRules(mp), ...wireWins(this.settings.length), ...(mp.noAssist ? { noAssist: true } : {}), ...wireDrone(mp) });
        this.net.flush();
        if (!this.manual && !mp.manual) return this._duelWaiting(mp, false, gate);
      } else {
        this._mpRemote = false;
        if (!this.manual && !mp.manual) return this._duelWaiting(mp, true, null);
      }
      this.ensureArena(mp.map);
    } else if (!this.post || this.mapKey !== mapKey(this.settings.map)) {
      this.ensureArena(this.settings.map);
    }
    this._enterDuelScene(mp);
    if (!mp || this.manual || mp.manual) {
      this.nextRound();
      this.input.lock();
      if (this.noLock) $('resumehint').classList.add('hidden');
      return;
    }
    return this._duelWaiting(mp, remote, null);
  }

  _enterDuelScene(mp) {
    clearRestart(this); // a pending restart request is answered by this start (src/duel_restart.js)
    setMatchRules(this, mp || { rp: settingsRules(this.settings).rp, drone: this.settings.drone }); // duel: never reflected friendly fire
    this.winsNeeded = mp ? cleanWins(mp.wn) : winsFor(this.settings.length); // rounds to win (src/match_length.js)
    this.hud.setPips?.(this.winsNeeded);
    this.input?.resetMagicMouseMatch?.();
    const pendingWx = !mp ? this._pendingWx : null;
    this._pendingWx = null;
    this.weather.begin(mp || pendingWx);
    this._pendingRound = null; this._waitRound = false; this._roundIntro = null;
    this.hud.show('menu', false);
    this.hud.show('end', false);
    this.hud.show('pause', false);
    $('settingsHome').appendChild(this.hud.settingsEl);
    this.hud.show('hud', true);
    duelPickEnd(this, false); // a restart between rounds
    this.paused = false;
    this.perf.t = 0; this.perf.n = 0;
    this.score = [0, 0];
    this.round = 0;
    this.taken = 0;
    this.timeScale = 1;
    this._releaseTimers();
    this.clearPendingHits?.();
    this.arsenal.setLoadout(this.settings.primary);
    this.arsenal.root.visible = true;
    this.hud.setScore(0, 0);
    this.hud.setFoe(mp ? t('hud.player', { n: mp.role === 'host' ? 2 : 1 }) : t('hudSoldier'));
    this.input.setTouchVisible(this.touchMode);
    this._syncRoster();
  }

  async _duelWaiting(mp, remote, preGate = null) {
    if (!preGate) this._duelGate?.abort('restart');
    this._resolveDuelWait?.();
    this._resolveDuelWait = null;
    this._duelPrepId = (this._duelPrepId || 0) + 1;
    const token = this._duelPrepId;
    this._duelPrepping = true;
    this._pendingRound = null;
    this._pendingDuelSync = null;
    this.deploying = true;
    this._showMenuMapBg(false);
    this.input.lock();
    this.hud.loadingStart('Starting match');
    await paintFrame();
    this.audio.init();
    const gate = preGate || (!remote ? (this._duelGate = createLoadingGate({ expectedIds: ['peer'], capMs: PREP_CAPS.gateMs })) : null);
    let waitTimer = null;
    try {
      if (this._duelPrepId !== token || !this.mp) return;
      const spec = !!(mp.rp && rulesOf(mp.rp).specials);
      await this.prepareMatch({
        map: mp.map, weather: mp.wx, weatherSeed: mp.ws,
        primary: this.settings.primary, specials: spec,
        countdownMs: (this.manual || mp.manual || (remote && (this._pendingDuelSync || this._pendingRound))) ? 0 : RULES.countdown * 1000,
        onProgress: (f, t) => { if (this._duelPrepId === token) this.hud.loading(prepShare(f), t); },
      });
      if (this._duelPrepId !== token || !this.mp || !this.deploying) return;
      const savedRound = this._pendingRound;
      const savedSync = this._pendingDuelSync;
      this._pendingRound = null;
      this._pendingDuelSync = null;
      this._enterDuelScene(mp);
      this.round = 0;
      this._waitRound = true;
      this.state = 'countdown';
      this.countT = 999;
      this.lastCount = 99;
      this.player.frozen = true;
      this.hud.hideBanner();
      this._duelPrepping = false;
      // the arena's first frames behind the overlay, before the round's wall clock (countdownEndsAt) starts on
      // either page: the host draws while the guest still loads, the guest before it reports ready
      await presentBehindVeil(this);
      if (this._duelPrepId !== token || !this.mp || this.state === 'menu') return;
      if (!remote) {
        if (!gate.done) this.hud.loading(START_BAR.waitFrom, 'Waiting for other players');
        const res = await gate.promise;
        if (this._duelPrepId !== token || !this.mp || this.state === 'menu' || res.reason === 'abort' || res.reason === 'restart' || res.reason === 'disconnect') return;
        await finishLoading(this); // 100 % on screen; the round, its 'round' message and the overlay off follow at once
        if (this._duelPrepId !== token || !this.mp || this.state === 'menu') return;
        this._waitRound = false;
        this.nextRound();
        this.input.lock();
        if (this.noLock) $('resumehint').classList.add('hidden');
      } else if (this.state === 'countdown' && this._waitRound && this.round === 0) {
        this.net.send({ t: 'ready', id: this.mpId });
        this.net.flush();
        if (savedSync) {
          recoveryMessage(this, savedSync.d, savedSync.f);
        } else if (savedRound) {
          this.nextRound(savedRound);
        } else {
          this.hud.loading(START_BAR.waitFrom, 'Waiting for other players');
          await new Promise((resolve) => {
            this._resolveDuelWait = resolve;
            waitTimer = setTimeout(resolve, PREP_CAPS.gateMs);
          });
          if (this._duelPrepId !== token || !this.mp || this.state === 'menu') return;
        }
      }
      if (remote && this._duelPrepId === token && this.state !== 'menu') {
        if (this._countdownPrep && !this._countdownPrep.done && remainingCountdownMs(this) < FAST_DEPLOY.minCountdownMs) {
          await flushDeferredPrep(this);
        }
        await finishLoading(this);
      }
    } finally {
      if (waitTimer !== null) clearTimeout(waitTimer);
      this._resolveDuelWait = null;
      this._duelPrepping = false;
      if (gate && this._duelGate === gate) this._duelGate = null;
      if (this._duelPrepId === token) { this.deploying = false; this.hud.loadingDone(); this._releaseRoundIntro(); }
    }
  }

  // ------------------------------------------------------------------ loop
  _frame(now) {
    requestAnimationFrame(this._frame);
    this._rawFrameMs = now - this.last; // unclamped: the loading veil waits for steady frames (src/veil_hold.js)
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.manual || this._buildingArena || (this._paintingReady && this.state === 'menu')) return;
    if (this.menuScene) {
      if (!this.contextLost && !document.hidden && this.frameGate.due(dt)) {
        this.frameCalls = 0; this.frameTris = 0;
        this.menuScene.draw(dt);
        this.drawn++; this.frames++;
      }
      this.debugOverlay?.update(dt);
      return;
    }
    this._tick(dt);
  }

  _tick(dt) {
    if (this._buildingArena || !this.post) return;
    this._tickT0 = performance.now(); // the frame's own main-thread time, for the resolution controllers (src/dynres_runtime.js)
    this.netSync.frames.tick(this._tickT0); // page frames: snapshots that waited for a frozen page (net_interp.js)
    this._flushDeferredTier(); // a stepped-down texture tier lands between rounds, not mid-fight
    // in a LAN match the world keeps running while the menu is open
    // behind the loading overlay nothing simulated is visible and the menu pose is reset at the match start:
    // do not spend frames on the menu simulation while a match prepares.
    if (!this.deploying && (!this.paused || this.mp) && !held(this)) { if (this.paused) this.input.releaseAll(); this.update(dt); }
    // Frame cap (60 Hz, 30 Hz in the battery saver): the simulation and the input run every frame, only
    // the drawing waits for its turn; a hidden tab or a lost GL context draws nothing.
    this._sinceDraw += dt;
    if (!document.hidden && !this.contextLost && !this.deploying && !this._qualityHold && this.frameGate.due(dt)) {
      const drawDt = this._sinceDraw; // time since the previous drawn frame, not since the last tick
      this._sinceDraw = 0;
      const inDyn = dynActive(this); // dynamic resolution and its GPU probe (src/dynres_runtime.js)
      probeBefore(this, drawDt, inDyn);
      const t0 = performance.now();
      this.render(drawDt);
      this.drawn++;
      this.hud.countFrame(drawDt);
      this.hud.veilFrame?.(this._rawFrameMs, performance.now());
      afterDraw(this, t0, drawDt, inDyn);
    }
    this.input.endFrame();
    this.frames++;
    if (!this.timing.match && this.state === 'live') this.timing.match = performance.now();
    this._perf(dt);
    if (this.debugOverlay) this.debugOverlay.update(dt);
  }

  // the map look's tier switches, run by the match warm-up before it compiles (src/match_draw.js syncQualityPools)
  _lookTier() { return prepareLookTier(this); }

  // desktop: the world scale runs on the presets and with the setting of src/config_dynres.js
  _worldResOn() { return worldResOn(this); }

  // WebGL context restored (iOS gives the context back after backgrounding): everything that only lived
  // on the GPU is rebuilt and the match keeps playing. Only a restore that fails sends the player back
  // to the menu (the toast below); the running round, the score and the peers are not reset here.
  _onContextRestored() {
    this.contextLost = false;
    this.gpuProbe?.dispose();
    this.gpuProbe = makeGpuProbe(this.profile?.cls, this.renderer.getContext());
    if (!this.envAssets) return;
    const selected = this.assetJob?.map;
    this.envAssets.reset();
    this.assetJob = null;
    if (this.menuScene) {
      this.menuScene.restore?.();
      if (selected) this.previewMap(selected);
      return;
    }
    prepareMapAssets(this, this.mapKey);
    try {
      this.lighting.apply(this.map.env, this.map.bounds, this.mapKey); // sky texture and the image-based lighting
      if (this.weather) this.weather.onMap();            // rain-cover map and overcast IBL baked on the GPU
      if (this.vmScene) this.vmScene.environment = this.scene.environment;
      if (this.gi?.tex) this.gi.tex.needsUpdate = true;
      else if (this.gi) this.gi.bake(this);
      this.pierMirrors?.restore();
      this.centralStage?.restore();
      this.parkLook?.restore();
      this.post.setQuality(this.qualityLevel);
      this.post.meter?.reset?.();
      this.post.resetHistory?.(); // the TAA history did not survive the context
      this.renderer.shadowMap.needsUpdate = true;
      if (this.arsenal?.picture?.scope?.reticle?.u?.uDigits?.value) this.arsenal.picture.scope.reticle.u.uDigits.value.needsUpdate = true;
      this.weaponThumbs?.restore?.();
      this.hud.loadingDone();
    } catch (e) {
      this.hud.toast('Graphics could not be restored - reload the page', 8000);
      if (this._inMatch()) this.toMenu();
      return;
    }
    this.hud.toast(t('toast.gfxRestored'), 2600);
  }

  // for automated checks: simulate without rendering, then one simulated step plus a rendered frame
  sim(dt = 1 / 60) {
    if (!this.paused) this.update(dt);
    this.input.endFrame();
  }
  draw(dt = 1 / 60) {
    if (!this.paused) this.update(dt);
    this.render(dt);
    this.input.endFrame();
    this.frames++;
  }

  // The GPU is behind with the resolution at its floor (src/dynres_runtime.js): the preset steps. A preset the
  // player chose is lowered only with the notice that offers it back (src/quality_notice.js).
  _gpuStuck() {
    const r = stuckStep(this);
    if (!r || r.deferred) return; // a deferred step is announced when it lands (_flushDeferredTier)
    this._announceQuality(r.level);
  }
  _announceQuality(level) {
    if (this.autoQuality || !this.loweredFrom) { this.hud?.toast?.(t('toast.gfxSet', { level: qualityName(level) })); return; }
    this.hud?.syncSettings?.();
    showQualityNotice({ from: qualityName(this.loweredFrom), to: qualityName(level), onKeep: () => { this.setSetting('keepQuality', true); this.hud?.syncSettings?.(); } });
  }

  _perf(dt) {
    // The cheap switches step down at once (post chain, shadow size and cadence, MSAA, effect pools);
    // the smaller photo texture tier is only flagged and re-decoded at a round break or the next
    // arena load, so a device that is already short of frames is not made to re-decode mid-fight.
    const level = perfStep(this, dt);
    if (level) this.hud.toast(t('toast.gfxSet', { level: qualityName(level) }));
  }

  // The deferred half of a mid-match step-down (src/quality_step.js): between rounds, at the end
  // screen or in the menu, never inside a fight.
  _flushDeferredTier() {
    const st = this.state;
    if (st === 'menu' || st === 'matchEnd') {
      const dq = takeDeferredQuality(this);
      if (dq) {
        this._ensureNormalCells?.();
        this._announceQuality(dq);
      }
    }
    if (!this.assetJob || (st !== 'roundEnd' && st !== 'menu' && st !== 'matchEnd')) return;
    takeDeferredTier(this, (g) => prepareMapAssets(g, g.assetJob.map, { prefetchOnly: st === 'menu' }));
  }

  // Ultra over its frame budget: a feature was switched off (k), or none is left ('tier': step down render scale, then defer drop to medium).
  _ultraStep(k) {
    if (k !== 'tier') return; // silent: nothing the player can act on in a fight (the ?debug readout shows it)
    if (!this.autoQuality || this.qualityLevel !== 'ultra') return;
    const U = RENDER.ultra;
    const curScale = this.post.scale || 1;
    if (curScale > U.scaleMin + 0.02) {
      const nextScale = Math.max(U.scaleMin, +(curScale * U.scaleStep).toFixed(2));
      this.post.setScale(nextScale);
      this.post.ultra.resetGovernor?.();
      return;
    }
    if (!this.deferredQuality) {
      this.deferredQuality = 'medium';
      this.textureTierStale = true;
    }
  }

  update(dt) {
    if (this.menuScene || this._buildingArena || this._duelPrepping) return;
    this.audio.update(dt, this); // listener, map reverb, voice clean-up (audio.js)
    const sdt = dt * this.timeScale;
    this.time += sdt;
    this.realTime += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      if (t.t > this.time) continue;
      this.timers.splice(i, 1);
      const fn = t.fn, data = t.data;
      try { fn.call(t, data); }
      finally { t.fn = null; t.data = null; this._timerPool.push(t); }
    }
    this.killcam.tick(dt); // kill replay: records the match, plays a replay (src/killcam_play.js)
    const st = this.state;
    if (st === 'menu' || st === 'matchEnd') {
      if (this.specials) this.specials.hide();
      this.streaks?.clear(); // the match is over: the rewards go (src/streaks_play.js)
      this.menuT += dt;
      this.bot.model.update(dt, 0, 0, this.bot.yaw + Math.sin(this.menuT * 0.4) * 0.3, 0, true);
      this.fx.update(dt);
      return;
    }
    const p = this.player, input = this.input;
    if (st === 'countdown') {
      if (this._waitRound) { this.fx.update(sdt); this.hud.update(dt); return; }
      // A cold arena can draw slowly. The online start clock must keep time through those frames.
      const picking = duelPickFrame(this, dt); // src/duel_pick.js: a solo duel waits for an open weapon picker
      this.countT = this.mp && !this.manual ? (this.countdownEndsAt - performance.now()) / 1000 : this.countT - (picking ? 0 : dt);
      const n = Math.ceil(this.countT - 0.7);
      if (n !== this.lastCount && n >= 1 && n <= RULES.countdown) { this.lastCount = n; this.hud.count(String(n)); this.audio.beep(false); }
      p.update(sdt, input, this.settings);
      this.arsenal.update(sdt, input, p, false);
      this.bot.model.update(sdt, 0, 0, this.bot.yaw, 0, true);
      this.fx.update(sdt);
      if (this.countT <= 0.7) {
        this.state = 'live';
        duelPickEnd(this, true);
        p.frozen = false;
        this.hud.count(t('hud.fight'));
        this.audio.beep(true);
        this.audio.say(t('say.fight'));
      }
    } else if (st === 'live') {
      if (this.duelPick) duelPickEnd(this, true); // live by another road (a recovered match): the card never stays
      p.update(sdt, input, this.settings);
      this.squad.update(sdt);
      this.arsenal.update(sdt, input, p, p.alive && !p.pilotLocked && !this.streaks?.blocksFire());
      this.ballistics.update(sdt);
      this.nades.update(sdt);
      this.proj.update(sdt);
      this.gadgets.update(sdt);
      this.trails.update(sdt);
      this.fx.update(sdt); // also steps this.destruct (src/fx.js)
      this.destruct?.lamps?.tick(sdt);
      this._modeClock(sdt, dt); // duel round timer (mode_duel.js) or the team match (mode_tdm.js)
      this.callouts.tick(sdt);
      if (p.alive && p.hp <= 35 && this.time - p.lastHurt > HEART.calm) {
        this.heartT = (this.heartT || 0) - dt;
        if (this.heartT <= 0) { this.heartT = HEART.period; this.heartAt = this.time; this.audio.heartbeat(); }
      }
    } else if (st === 'roundEnd') {
      this.timeScale = damp(this.timeScale, 1, 1.4, dt);
      p.update(sdt, input, this.settings);
      this.squad.update(sdt);
      this.arsenal.update(sdt, input, p, false);
      this.ballistics.update(sdt);
      this.nades.update(sdt);
      this.proj.update(sdt);
      this.gadgets.update(sdt);
      this.trails.update(sdt);
      this.fx.update(sdt); // also steps this.destruct (src/fx.js)
      duelPickFrame(this, dt);
      this._roundEndClock(dt); // next round or match end (mode_duel.js)
    }
    if (this.specials) this.specials.step(sdt);
    this.streaks?.step(sdt); // kill-streak rewards (src/streaks_play.js)
    this.ping?.step(); // the team ping (src/ping_play.js)
    this.hud.update(dt);
    this.seek.update(sdt);
    if (this.mp && this.state !== 'menu' && this.state !== 'matchEnd') this._netTick(dt);
  }

  render(dt) {
    if (this._buildingArena) return;
    this.frameCalls = 0; this.frameTris = 0; // one frame = every render call from here to the end of this method
    if (this.menuScene) { this.menuScene.draw(dt); return; }
    if (this.pendingStaticBatches) {
      batchStaticPasses(this.world, this.mapKey === 'town', this.mapKey === 'town' ? this.lighting.sunDir.toArray() : null);
      this.pendingStaticBatches = false;
    }
    if (this.mapKey === 'hkcentral' && this.post.gtao.enabled && !this.world.userData.showNormalCells) {
      this.world.userData.showNormalCells = normalCells(this.world);
    }
    this.M.tick(this.realTime, this.qualityLevel); // water ripples + surface-detail quality (materials_world.js)
    const cam = this.camera, st = this.state;
    let camPresActive = false;
    if (st === 'menu' || st === 'matchEnd' || st === 'loading') {
      const a = this.menuT * 0.05 + 0.9;
      const mc = this.map.cam || [30, 23, 6.2], fc = this.map.focus || [0, 1.7, 0]; // orbit radii + height, orbit centre
      cam.position.set(fc[0] + Math.cos(a) * mc[0], mc[2] + Math.sin(this.menuT * 0.11) * 0.9, fc[2] + Math.sin(a) * mc[1]);
      cam.lookAt(fc[0], fc[1], fc[2]);
      if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    } else if (this.killcam.applyCamera(cam, dt)) { /* the kill replay: the killer's view */ }
    else if (this.specials && this.specials.applyCamera(cam, this.settings)) { /* drone camera replaces the body view */ }
    else if (!this.spectate.apply(cam, dt)) {
      this.player.applyCamera(cam, this.settings, this.time);
      this.arsenal.applyFeel(cam);
      camPresActive = !!this.arsenal.picture?.applyCamera?.(this, dt);
    }
    try {
      cam.updateMatrixWorld();
      // first-person lighting follows the world sun and dims when the player stands in shadow
      _q.copy(cam.quaternion).invert();
      orientViewEnvironment(this.vmScene.environmentRotation, this.scene.environmentRotation, cam.quaternion);
      this.vmSun.position.copy(this.lighting.sunDir).applyQuaternion(_q);
      let lit = 1;
      if (this._inMatch()) {
        const e = this.player.eyePos(_v);
        const s = this.lighting.sunDir;
        lit = this.physics.los(e.x, e.y, e.z, e.x + s.x * 70, e.y + s.y * 70, e.z + s.z * 70) ? 1 : 0.1;
      }
      this.vmSunK = damp(this.vmSunK, lit, 7, dt);
      this.vmSun.intensity = 3.4 * this.vmSunK;
      this.vmHemi.intensity = 0.85; // weather and the camera probe set indirect light below
      this.vmScene.environmentIntensity = 1.0;
      this.weather.frame(dt); // precipitation, sky, lightning, weather sound; dims the viewmodel lights
      this.lighting.update(this.realTime);
      this.gi.frame(this, dt); // indirect light uniforms, eye adaptation (after the weather's exposure)
      if (this.vmScene.visible) this.specials?.alignMuzzle();
      if(this.lighting.daylight) updateDaylightAir(this);
      this.updateSoldierSurfaces ||= soldierSurfaces(this);
      const nearby = this.updateSoldierSurfaces(this.pierMirrors?.reflectsActors || this.centralStage?.mirror.reflectsActors || this.parkLook?.reflectsActors);
      this.pierMirrors?.update(nearby);
      this.centralStage?.update(nearby);
      this.parkLook?.update(nearby);
      if (this.mapKey === 'bridge') applyBridgeTier(this.world, this.qualityLevel); // desktop-only bridge detail (src/bridge_tier.js)
      if (this.lighting.village) updateNamwaiAir(this); // sun shafts and puddle mirror switch of the Nam Wai look
      this.arsenal.picture.render(this);
    } finally {
      if (camPresActive) this.arsenal.picture.restoreCamera(this);
      this.killcam.restore();
    }
  }
};
// lobby (lobby.js), in-match messages (net_game.js), duel rounds (mode_duel.js)
// combat events and the roster (hits.js)
mixin(Game, LobbyPart); mixin(Game, NetGamePart); mixin(Game, DuelPart); mixin(Game, CombatPart); mixin(Game, RosterEntsPart); mixTeam(Game);

installManifest(); // Android Add to Home screen opens full screen (src/web_manifest.js)
const game = new Game();
window.__game = game;
installPerfReport(game); // ?perf=1 only: load and frame-time readout after a match (src/perf_report.js)
if ((typeof __LOOKDEV__ === 'undefined' || __LOOKDEV__) && new URLSearchParams(location.search).has('show')) import('./lookdev_boot.js').then((m) => m.installLookdev(game)); // ?show=<stage>: look-development stages
game.init().then(() => { game.ready = true; }).catch((e) => {
  console.error('BOOT FAILED', (e && e.stack) || e);
  const lt = $('loadtext');
  if (lt) lt.textContent = t('bootFailed', { msg: e && e.message ? e.message : e });
});
