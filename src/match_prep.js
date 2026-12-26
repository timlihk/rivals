// Orchestrates cold-start match preparation behind the loading screen / veil so
// first-second combat hits zero uncompiled shaders, sync pack decodes, or unbaked HD/audio.
import * as THREE from 'three';
import { prepareMapAssets, waitForMatchPacks } from './asset_loading.js';
import { ensureMapVehiclesReady } from './vehicle_real_pack.js';
import { preparePaths } from './match_paths.js';
import { prepareHud } from './hud_prepare.js';
import { prepareDrawResources, drawVariants, drawWorldShadow, syncQualityPools } from './match_draw.js';
import { hookTree } from './gi_shader.js';
import { prioritizeFits, finishFits, fitSlice, ensureFit } from './viewmodel_fit_queue.js';
import { SPECIALS_IDS } from './config_specials.js';
import { finishHD, stepHD, drainHDSync, wantHD, isProceduralWeapon } from './viewmodel_hd.js';
import { warmSlotsNow, precompileViewmodelAsync, createOpticWarmer, createWeaponWarmer } from './viewmodel_warm.js';
import { createPickableWarm, chainPrep, warmRealViews, PICKABLE_VEIL_MS } from './warm_pickables.js';
import { MAPS } from './maps.js';
import { FAST_DEPLOY } from './config_prep.js';
import { shouldDeferWeaponPrep, planWeaponPrep, createCountdownPrep, flushDeferredPrep } from './countdown_prep.js';
import { withSoldierAsset } from './soldier_asset.js';
import { baseMaterial } from './soldier_team_shader.js';
import { flashWarmMaterials } from './soldier_flash_warm.js';
import { createLoadProgress } from './load_progress.js';
import { compileAsyncCapped } from './load_warm.js';
import { setAnisotropy } from './textures.js';
import { photoAnisotropy } from './config_render.js';
import { PREP_CAPS, warmupKey, runWithCap, createLoadingGate, paintTeamReady } from './loading_gate.js';

export { PREP_CAPS, warmupKey, runWithCap, createLoadingGate, flushDeferredPrep };

function buildCountdownDeps(game, deferred, getAudioJob = null) {
  const opticWarmer = deferred.optic ? createOpticWarmer(game.arsenal, game.qualityLevel) : null;
  let weaponWarmer = null;
  const getWeaponWarmer = () => (weaponWarmer ||= createWeaponWarmer(game.arsenal, deferred.warm));
  return {
    stepOptic: () => (opticWarmer ? opticWarmer.step() : { done: true, waiting: false }),
    stepHD: (ids, ms) => stepHD(ids, ms),
    stepFits: (ids, ms) => {
      const models = game.arsenal?.models;
      if (!models || !ids?.length) return true;
      for (const id of ids) {
        const w = models[id];
        if (!w) continue;
        if (!fitSlice(w, ms)) return false;
      }
      return true;
    },
    stepWarm: (_ids, ms) => getWeaponWarmer().step(ms),
    drainAll: () => {
      const models = game.arsenal?.models;
      drainHDSync(deferred.hd);
      if (models) {
        for (const id of [...deferred.fits, ...deferred.hd]) ensureFit(models[id]);
      }
      getWeaponWarmer().drainSync();
      opticWarmer?.drainSync();
    },
    flushAsync: async (capMs) => {
      const stop = now() + capMs;
      const left = (cap) => Math.max(0, Math.min(cap, stop - now()));
      const models = game.arsenal?.models;
      if (deferred.hd.length) {
        await runWithCap(finishHD(deferred.hd, left(PREP_CAPS.hdMs), FAST_DEPLOY.veilHdSliceMs), left(PREP_CAPS.hdMs));
      }
      const needFits = [
        ...deferred.fits,
        ...deferred.hd.filter((id) => models?.[id] && !models[id].hd),
      ];
      if (needFits.length) await finishFits(models, needFits);
      if (deferred.warm.length) {
        await runWithCap(warmSlotsNow(game.arsenal, deferred.warm, left(PREP_CAPS.warmMs)), left(PREP_CAPS.warmMs));
      }
      if (deferred.optic) {
        opticWarmer?.dispose();
        await runWithCap(game.arsenal?.picture?.warmAsync?.(game.qualityLevel, left(FAST_DEPLOY.opticCapMs)), left(FAST_DEPLOY.opticCapMs));
      }
      const aj = typeof getAudioJob === 'function' ? getAudioJob() : getAudioJob;
      if (aj) {
        await runWithCap(aj, left(PREP_CAPS.audioMs));
      }
    },
  };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const budget = (stopAt, cap) => Math.max(0, Math.min(cap, stopAt - now()));

function makeWarmTarget(game) {
  const r = game?.renderer;
  if (!r || typeof THREE.WebGLRenderTarget !== 'function') return null;
  const src = game.post?.composer?.readBuffer;
  const type = src ? src.texture.type : THREE.HalfFloatType;
  const samples = src ? src.samples : 0;
  try { return new THREE.WebGLRenderTarget(1, 1, { type, samples }); } catch { return null; }
}

function collectSoldiers(game, isTeam) {
  const seen = new Set();
  const list = [];
  if (game?.bot) list.push(game.bot);
  if (isTeam && Array.isArray(game?.pool?.all)) {
    for (const b of game.pool.all) {
      if (!list.includes(b)) list.push(b);
    }
  }
  const savedList = [];
  const nearby = [];
  const targetTeams = isTeam ? [-1, 0, 1] : [-1];
  for (let i = 0; i < list.length; i++) {
    const bot = list[i];
    const m = bot?.model;
    if (!m || !m.root || seen.has(m)) continue;
    seen.add(m);
    const prevTeam = bot.team;
    const desiredTeam = targetTeams[Math.min(i, targetTeams.length - 1)];
    if (isTeam && typeof bot.setTeam === 'function' && i > 0 && prevTeam !== desiredTeam) {
      try { bot.setTeam(desiredTeam); } catch { /* ignore */ }
    }
    const rec = { bot, prevTeam, changedTeam: isTeam && i > 0 && prevTeam !== desiredTeam, m, rootVis: m.root.visible, gun: m.state?.gun, guns: [], body: m.state?.body, baseMat: m.state?.baseMat };
    if (m.state) {
      const { seen, drawn, camDist, body } = m.state;
      rec.pose = { seen, drawn, camDist };
      rec.material = body?.material;
    }
    m.root.visible = true;
    // Gun clones share geometry. Draw the full catalogue once, but send each
    // soldier's own skinning texture and team vertex data to the GPU.
    if (!savedList.length) for (const w of new Set(Object.values(m.guns || {}))) {
      rec.guns.push([w.group, w.group.visible, w.lite, w.lite?.layers.mask]);
      w.group.visible = true;
      if (w.lite) w.lite.layers.enable(0);
    }
    if (m.state?.body && m.state?.rig) nearby.push(m.state);
    savedList.push(rec);
  }
  return { savedList, nearby, primarySaved: savedList[0] || null };
}

function restoreSoldiers(savedList) {
  if (!savedList) return;
  for (const s of savedList) {
    const { bot, prevTeam, changedTeam, m, rootVis, guns, body, baseMat } = s;
    for (const [grp, vis, lite, mask] of guns) {
      grp.visible = vis;
      if (lite && mask !== undefined) lite.layers.mask = mask;
    }
    if (body) body.material = baseMaterial(s.material);
    if (s.pose) Object.assign(m.state, s.pose);
    if (changedTeam && typeof bot.setTeam === 'function') {
      try { bot.setTeam(prevTeam ?? -1); } catch { /* ignore */ }
    }
    m.root.visible = rootVis;
  }
}

export async function prepareMatch(game, opts = {}) {
  if (!game) return { warmed: false, cached: false, key: '', skipped: [], report: null };
  const tStart = now();
  const map = opts.map || game.settings?.map || game.mapKey || 'pier';
  const totalMs = opts.totalMs ?? PREP_CAPS.totalMs;
  const stopAt = tStart + totalMs;
  const poolCount = opts.poolCount | 0;
  const isTeam = !!(opts.team || poolCount > 0 || game.mode === 'tdm' || game.mode === 'hold' || game.mode === 'ctf' || game.mode === 'coop');
  const skipped = [];

  let qualityChanged = false;
  if (game._pendingQuality) {
    qualityChanged = game.qualityLevel !== game._pendingQuality;
    game.qualityLevel = game._pendingQuality;
    game._pendingQuality = null;
    if (game.renderer) {
      setAnisotropy(photoAnisotropy(game.qualityLevel, game.renderer.capabilities.getMaxAnisotropy()));
    }
    if (game.post) {
      game.post.setScale?.(1);
      game.scaleCtl?.reset?.(1);
      game.post.setQuality?.(game.qualityLevel, { prewarm: false });
      game._ensureNormalCells?.();
    }
  }

  const preset = opts.preset || ((game.assetJob?.map === map && game.assetJob?.allSettled && game.post && game.mapKey === map) ? 'warm' : 'cold');
  const prog = createLoadProgress({
    preset,
    maxBeforePlayable: 0.98,
    onUpdate: (pct, label) => {
      try { opts.onProgress?.(pct, label || 'Preparing arena'); } catch { /* listener guard */ }
    },
  });
  prog.setStage('packs', 0, 'Starting match');

  const wxKey = opts.weather || game.weather?.key || game.settings?.weather || 'clear';
  const primary = opts.primary || game.settings?.primary;
  const allowSpecial = opts.specials ?? game.lobby?.rules?.specials ?? game.specials?.allowed?.() ?? game.rules?.specials ?? game.matchRules?.specials ?? false;
  const key = warmupKey(game, map, wxKey, { team: isTeam, poolCount, primary, specials: allowSpecial });

  const defer = shouldDeferWeaponPrep({ manual: game.manual, forceVeil: opts.forceVeil, countdownMs: opts.countdownMs, fast: !!game.params?.has?.('fastdeploy') });
  if (game.post && game.mapKey === map && game.builtWithProps && !qualityChanged && game._lastWarmedKey === key && !opts.force && !(poolCount > (game.pool?.all?.length || 0))) {
    if (game.weather && opts.weather) {
      try { game.weather.set(opts.weather, opts.weatherSeed ?? 1); } catch { /* preview fallback */ }
    }
    if (game.arsenal && (opts.primary || game.settings?.primary)) {
      game.arsenal.setLoadout(opts.primary || game.settings.primary);
    }
    if (!defer && game._countdownPrep && !game._countdownPrep.done) {
      await game._countdownPrep.flushAsync(budget(stopAt, FAST_DEPLOY.drainCapMs));
    }
    prog.complete('Arena ready'); // 1: the caller maps it into its share of the start bar
    const report = {
      map, cached: true, totalMs: +(now() - tStart).toFixed(1),
      downloadBytes: 0, downloadMs: 0, decodeMs: 0, uploadMs: 0,
      buildMs: 0, poolMs: 0, vehiclesMs: 0, weaponsMs: 0, shaderLinkMs: 0, warmDrawsMs: 0, audioMs: 0,
      deferredWeapons: !!(game._countdownPrep && !game._countdownPrep.done),
      skipped,
    };
    game._lastPrepReport = report;
    // a rematch: weapons not drawn yet in their present form (a new pick, a model swapped since) get their turn
    if (!game._countdownPrep || game._countdownPrep.done) game._countdownPrep = createPickableWarm(game);
    return { warmed: true, cached: true, key, skipped, report };
  }

  let downloadBytes = 0, downloadMs = 0, decodeMs = 0, uploadMs = 0;
  let buildMs = 0, poolMs = 0, vehiclesMs = 0, weaponsMs = 0, shaderLinkMs = 0, warmDrawsMs = 0, audioMs = 0;
  let audioJob = null;

  const earlyIds = [primary, ...SPECIALS_IDS];
  prioritizeFits(game.arsenal?.models, earlyIds);
  // Stage 1: Promote or fetch + upload map packs
  if (typeof game.ensureArenaAsync === 'function' || typeof game.ensureArena === 'function') {
    const prevProg = game.assetProgress;
    game.assetProgress = (f, text) => prog.setStage('packs', Math.max(0, Math.min(1, f)), text || 'Downloading map');
    let job = null;
    try {
      job = prepareMapAssets(game, map, { retry: true, prefetchOnly: false });
      if (job?.prefetchFraction || job?.fraction) {
        prog.setStage('packs', job.fraction || job.prefetchFraction || 0.05, job.label || 'Downloading map');
      }
      if (job && !job.allSettled) {
        const cap = budget(stopAt, PREP_CAPS.packsMs);
        const packRes = await runWithCap(waitForMatchPacks(job, cap), cap);
        if (packRes.timedOut || !job.allSettled) skipped.push('packs');
      }
    } finally {
      game.assetProgress = prevProg;
    }
    if (job?.metrics) {
      downloadBytes = job.metrics.downloadBytes || 0;
      downloadMs = job.metrics.downloadMs || 0;
      decodeMs = job.metrics.decodeMs || 0;
      uploadMs = job.metrics.uploadMs || 0;
    } else if (game.envAssets?.lastTiming) {
      decodeMs = game.envAssets.lastTiming.decodeMs || 0;
      uploadMs = game.envAssets.lastTiming.uploadMs || 0;
    }
    prog.setStage('packs', 1, 'Building arena');

    // Stage 2: Yielded arena build + soldier pool + vehicles
    const tBuild0 = now();
    if (typeof game.ensureArenaAsync === 'function') {
      await game.ensureArenaAsync(map, (f, lbl) => prog.setStage('build', f, lbl || 'Building arena'));
    } else {
      prog.setStage('build', 0.25, 'Building arena');
      game.ensureArena(map);
    }
    buildMs = now() - tBuild0;
  }

  if (game.weather && opts.weather) {
    try { game.weather.set(opts.weather, opts.weatherSeed ?? 1); } catch { /* preview fallback */ }
  }
  if (game.arsenal && (opts.primary || game.settings?.primary)) {
    game.arsenal.setLoadout(opts.primary || game.settings.primary);
  }
  if (!defer && game.renderer && game.audio?.prepareForMap) {
    audioJob = game.audio.prepareForMap(map, MAPS[map] || game.map, { deadlineMs: budget(stopAt, PREP_CAPS.audioMs) }).catch(() => false);
  }
  prog.setStage('build', 1, 'Arena built');
  if (poolCount > 0 && typeof game.ensurePool === 'function') {
    const tPool0 = now();
    const poolRes = await runWithCap(game.ensurePool(poolCount, (f) => prog.setStage('pool', f, 'Preparing soldiers')), budget(stopAt, FAST_DEPLOY.poolCapMs));
    poolMs = now() - tPool0;
    if (poolRes.timedOut) skipped.push('pool');
  }
  prog.setStage('pool', 1, 'Soldiers ready');
  prog.setStage('vehicles', 0, 'Loading vehicles');
  const tVeh0 = now();
  const vehCap = budget(stopAt, PREP_CAPS.vehiclesMs);
  const vehRes = await runWithCap(ensureMapVehiclesReady(game, vehCap), vehCap);
  vehiclesMs = now() - tVeh0;
  if (vehRes.timedOut) skipped.push('vehicles');
  prog.setStage('vehicles', 1, 'Vehicles ready');

  // Headless / test environment without WebGLRenderer
  if (!game.renderer) {
    game._lastWarmedKey = key;
    const report = {
      map, cached: false, totalMs: +(now() - tStart).toFixed(1),
      downloadBytes, downloadMs: +downloadMs.toFixed(1), decodeMs: +decodeMs.toFixed(1), uploadMs: +uploadMs.toFixed(1),
      buildMs: +buildMs.toFixed(1), poolMs: +poolMs.toFixed(1), vehiclesMs: +vehiclesMs.toFixed(1),
      weaponsMs: 0, shaderLinkMs: 0, warmDrawsMs: 0, audioMs: 0, skipped,
    };
    game._lastPrepReport = report;
    prog.complete('Arena ready');
    return { warmed: true, cached: false, key, skipped, report };
  }

  // Stage 3a: Carried weapon HD models, viewmodel shaders, optic overlay, soldier asset.
  // When a full countdown is guaranteed (defer = true), only the active weapon in hand (HD + hands
  // + warm + soldier rig) finishes behind the veil so frame 1 looks right with zero pop; hidden
  // off-hand slots, specials, deferred warms, and optic warm-up run time-sliced in the countdown.
  const tWep0 = now();
  const weaponSteps = {};
  prog.setStage('weapons', 0.05, 'Preparing weapons');
  game._countdownPrep = null;
  const slots = game.arsenal?.slots || [];
  const immediate = [...new Set([...slots, ...SPECIALS_IDS])];
  const proceduralIds = new Set(immediate.filter(isProceduralWeapon));
  const plan = planWeaponPrep({ slots, specials: SPECIALS_IDS, allowSpecial, wantHD: wantHD(), proceduralIds });
  prioritizeFits(game.arsenal?.models, defer ? [...plan.veil.fits, ...plan.deferred.fits] : immediate);
  // The arena bake runs before soldiers and the held models exist. Install their shared world-material
  // hooks first, so the world programs compiled below match the materials the match actually draws.
  preparePaths(game.nav);
  if (isTeam) game._prepareTeamFacings?.();
  prepareHud(isTeam);
  const variants = prepareDrawResources(game);
  if (game.gi && game.scene) hookTree(game.scene);
  // The world's materials are final now: issue all world shader links in one burst so KHR parallel
  // compiler threads start linking immediately while the CPU runs active-weapon HD bake/fit below.
  const worldTarget = game.post?.ultra?.on ? game.post.ultra.worldTarget?.() : game.post?.composer?.renderTarget1;
  if (worldTarget && game.renderer && game.scene && game.camera) {
    game._arenaPrewarm = compileAsyncCapped(game.renderer, game.scene, game.camera, worldTarget, PREP_CAPS.warmMs).catch(() => false);
  } else if (game.post?.prewarmAsync) {
    game._arenaPrewarm = game.post.prewarmAsync(PREP_CAPS.warmMs).catch(() => false);
  }
  // Active weapon & FpBody share materials between lite and HD: start compiling them in parallel too.
  if (plan.veil.warm.length) precompileViewmodelAsync(game.arsenal, plan.veil.warm[0]);
  const models = game.arsenal?.models;
  weaponSteps.setup = +(now() - tWep0).toFixed(1);
  if (defer) {
    if (plan.veil.hd.length) {
      const hdRes = await runWithCap(finishHD(plan.veil.hd, budget(stopAt, PREP_CAPS.hdMs), FAST_DEPLOY.veilHdSliceMs), budget(stopAt, PREP_CAPS.hdMs));
      if (hdRes.timedOut) skipped.push('hd');
    }
    const needVeilFits = [
      ...plan.veil.fits,
      ...plan.veil.hd.filter((id) => models?.[id] && !models[id].hd),
    ];
    if (needVeilFits.length) {
      await finishFits(models, needVeilFits, f => prog.setStage('weapons', 0.05 + f * 0.35, 'Preparing hands'));
    }
    prog.setStage('weapons', 0.55, 'Compiling weapons');
    const vmRes = await runWithCap(warmSlotsNow(game.arsenal, plan.veil.warm, budget(stopAt, PREP_CAPS.warmMs)), budget(stopAt, PREP_CAPS.warmMs));
    if (!vmRes.ok || vmRes.value === false) skipped.push('viewmodels');
    const solRes = await runWithCap(new Promise(resolve => withSoldierAsset(() => resolve())), budget(stopAt, FAST_DEPLOY.soldierCapMs));
    if (solRes.timedOut) skipped.push('soldierAsset');
    const cdPrep = createCountdownPrep(game, plan.deferred, buildCountdownDeps(game, plan.deferred, () => audioJob));
    game._countdownPrep = chainPrep(cdPrep, createPickableWarm(game));
    globalThis.__vmCountdownPrep = cdPrep.stats;
  } else {
    const hdIds = wantHD() ? slots.filter(isProceduralWeapon) : [];
    const hdSet = new Set(hdIds);
    const nonHdImmediate = immediate.filter((id) => !hdSet.has(id));
    let t = now();
    const lap = (k) => { weaponSteps[k] = +(now() - t).toFixed(1); t = now(); };
    // the hand fits run on background threads (src/geo_worker_host.js) and only pose the hands: the shader warm-up
    // below does not need them, so they are awaited last, when they are usually done
    const hdRes = await runWithCap(finishHD(slots, budget(stopAt, PREP_CAPS.hdMs), FAST_DEPLOY.veilHdSliceMs), budget(stopAt, PREP_CAPS.hdMs));
    if (hdRes.timedOut) skipped.push('hd');
    const failedHdFits = hdIds.filter((id) => models?.[id] && !models[id].hd);
    if (failedHdFits.length) await finishFits(models, failedHdFits);
    lap('hd');
    prog.setStage('weapons', 0.45, 'Compiling weapons');
    const vmRes = await runWithCap(warmSlotsNow(game.arsenal, immediate, budget(stopAt, PREP_CAPS.warmMs)), budget(stopAt, PREP_CAPS.warmMs));
    if (!vmRes.ok || vmRes.value === false) skipped.push('viewmodels');
    lap('warm');
    const optRes = await runWithCap(game.arsenal?.picture?.warmAsync?.(game.qualityLevel, budget(stopAt, FAST_DEPLOY.opticCapMs)), budget(stopAt, FAST_DEPLOY.opticCapMs));
    if (optRes.timedOut) skipped.push('optic');
    lap('optic');
    const solRes = await runWithCap(new Promise(resolve => withSoldierAsset(() => resolve())), budget(stopAt, FAST_DEPLOY.soldierCapMs));
    if (solRes.timedOut) skipped.push('soldierAsset');
    lap('soldier');
    if (nonHdImmediate.length) {
      await finishFits(models, nonHdImmediate, f => prog.setStage('weapons', 0.85 + f * 0.15, 'Preparing hands'));
    }
    lap('fits');
    // every other weapon that can be picked in the match is drawn once during the countdown (src/warm_pickables.js)
    game._countdownPrep = createPickableWarm(game);
    globalThis.__vmCountdownPrep = game._countdownPrep.stats;
  }
  weaponsMs = now() - tWep0;
  prog.setStage('weapons', 1, 'Weapons ready');

  // Stage 3b: Soldiers, FX, grenades, projectiles, mirrors, flash, and full post-process pipeline
  prog.setStage('shaders', 0.05, 'Preparing graphics');
  syncQualityPools(game);
  const rt = makeWarmTarget(game);
  const soldierState = collectSoldiers(game, isTeam);
  const nearby = soldierState.nearby;
  const tShader0 = now();
  let extraDrawMs = 0;
  try {
    const fxRes = await runWithCap(game.fx?.warm?.(game.renderer, game.camera, rt, budget(stopAt, FAST_DEPLOY.fxCapMs)), budget(stopAt, FAST_DEPLOY.fxCapMs));
    if (fxRes.timedOut) skipped.push('fx');
    prog.setStage('shaders', 0.28, 'Preparing graphics');
    const nadeRes = await runWithCap(game.nades?.warm?.(rt, budget(stopAt, FAST_DEPLOY.nadeCapMs)), budget(stopAt, FAST_DEPLOY.nadeCapMs));
    if (nadeRes.timedOut) skipped.push('nades');
    const projRes = await runWithCap(game.proj?.warm?.(rt, allowSpecial, budget(stopAt, FAST_DEPLOY.projCapMs)), budget(stopAt, FAST_DEPLOY.projCapMs));
    if (projRes.timedOut) skipped.push('proj');
    prog.setStage('shaders', 0.5, 'Preparing reflections');
    const tMirror0 = now();
    try { game.pierMirrors?.warm?.(nearby); } catch { /* ignore */ }
    try { game.centralStage?.mirror?.warm?.(nearby); } catch { /* ignore */ }
    try { game.parkLook?.warm?.(nearby); } catch { /* ignore */ }
    const ps = soldierState.primarySaved;
    if (ps?.body && ps.baseMat && rt) {
      const { body, baseMat } = ps;
      const prevRt = game.renderer.getRenderTarget();
      try {
        // every flash program a soldier can need at this tier (src/soldier_flash_warm.js), behind the veil
        game.renderer.setRenderTarget(rt);
        for (const m of flashWarmMaterials(baseMat)) {
          body.material = m;
          game.renderer.render(game.scene, game.camera);
        }
        body.material = baseMat;
        drawWorldShadow(game, ps.m);
      } catch { skipped.push('worldShadow'); }
      finally {
        body.material = baseMat;
        game.renderer.setRenderTarget(prevRt);
      }
    }
    extraDrawMs += now() - tMirror0;
    prog.setStage('shaders', 1, 'Shader preparation complete');
    prog.setStage('warm', 0, 'Drawing effects');
    const preWarmTotal = now() - tShader0;
    // the world compile started when the arena was built; it has been linking in parallel until now
    if (game._arenaPrewarm) { try { await game._arenaPrewarm; } catch { /* warmed by warmFrame */ } game._arenaPrewarm = null; }
    const limit = budget(stopAt, PREP_CAPS.warmMs);
    const warmRes = await runWithCap(game.post?.warmFrame?.(limit, draw => {
      prog.setStage('warm', 0.5, 'Drawing effects');
      drawVariants(game, variants, soldierState.savedList, draw);
    }), limit);
    if (!warmRes.ok) skipped.push('warmFrame');
    const wf = warmRes.value;
    if (wf && typeof wf === 'object' && Number.isFinite(wf.compileMs)) {
      shaderLinkMs = Math.max(0, preWarmTotal - extraDrawMs) + wf.compileMs;
      warmDrawsMs = extraDrawMs + (wf.drawMs || 0);
    } else {
      const postEnd = now() - tShader0;
      shaderLinkMs = Math.max(0, postEnd - extraDrawMs);
      warmDrawsMs = extraDrawMs;
    }
  } finally {
    restoreSoldiers(soldierState.savedList);
    if (rt) rt.dispose();
  }
  // Every other weapon that can be picked in the match gets its first draw here, where it cannot be seen: three
  // of them (sniper, crossbow, homing) hold a frame for 70 to 175 ms the first time their own programs are
  // used, however long ago those were compiled. Capped; what is left goes to the countdown's slices.
  const tPick0 = now();
  if (!defer && game.arsenal?.models) {
    const rest = Object.keys(game.arsenal.models).filter((id) => !immediate.includes(id));
    const cap = budget(stopAt, PICKABLE_VEIL_MS);
    await runWithCap(warmSlotsNow(game.arsenal, rest, cap), cap); // not in `skipped`: nothing a rematch must redo
    await runWithCap(warmRealViews(game, budget(stopAt, PICKABLE_VEIL_MS)), budget(stopAt, PICKABLE_VEIL_MS)); // the pack models
  }
  const pickablesMs = now() - tPick0;
  prog.setStage('warm', 1, 'Graphics ready');

  // Stage 4: Pre-render SoundBank & decode priority audio clips.
  // When deferring into a guaranteed countdown, kick off audio preparation right after warmFrame
  // (so ensureReverb finishes behind the veil without contending with arena build/weapons, while
  // SoundBank warm-up and clip decode finish asynchronously during the first ~0.5 s of countdown);
  // flushDeferredPrep awaits it behind the veil if the countdown is skipped or shortened.
  prog.setStage('audio', 0.1, 'Preparing audio');
  const tAud0 = now();
  if (defer) {
    if (!audioJob && game.audio?.prepareForMap) {
      audioJob = game.audio.prepareForMap(map, MAPS[map] || game.map, { deadlineMs: budget(stopAt, PREP_CAPS.audioMs) }).catch(() => false);
    }
  } else {
    const audRes = await runWithCap(audioJob || game.audio?.prepareForMap?.(map, game.map, { deadlineMs: budget(stopAt, PREP_CAPS.audioMs) }), budget(stopAt, PREP_CAPS.audioMs));
    if (audRes.timedOut) skipped.push('audio');
  }
  audioMs = now() - tAud0;
  prog.setStage('audio', 1, 'Ready');
  prog.complete('Arena ready');
  if (isTeam) await paintTeamReady(game);

  game._lastWarmedKey = skipped.length ? null : warmupKey(game, map, wxKey, {
    team: isTeam, poolCount, primary, specials: allowSpecial,
  });
  const report = {
    map, cached: false, totalMs: +(now() - tStart).toFixed(1),
    downloadBytes, downloadMs: +downloadMs.toFixed(1), decodeMs: +decodeMs.toFixed(1), uploadMs: +uploadMs.toFixed(1),
    buildMs: +buildMs.toFixed(1), poolMs: +poolMs.toFixed(1), vehiclesMs: +vehiclesMs.toFixed(1),
    weaponsMs: +weaponsMs.toFixed(1), shaderLinkMs: +shaderLinkMs.toFixed(1), warmDrawsMs: +warmDrawsMs.toFixed(1),
    audioMs: +audioMs.toFixed(1), pickablesMs: +pickablesMs.toFixed(1), deferredWeapons: !!defer, weaponSteps, skipped,
  };
  game._lastPrepReport = report;
  return { warmed: true, cached: false, key, skipped, report };
}
