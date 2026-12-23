// A map selection owns its decode work. Starting the same map joins that job.
// A guest enters synchronously with complete material slots, regardless of Wi-Fi.
import { createEnvironment } from './assets_env.js';
import { loadPropAssets, selectPropFiles, propTextures } from './assets_props.js';
import { placeStreamedProp, refreshClutterMaterials } from './props_clutter.js';
import { replacePropPreviews } from './asset_prop_preview.js';
import { tierOf, propGroups } from './asset_pack_groups.js';
import { flagSceneProps } from './scene_props.js';
import { ASSET_PACK_CONFIG } from './asset_pack_format.js';
import { applyTextureLevel } from './texture_tier.js';
import { releaseWorldTextures } from './texture_release.js';
import { texScale } from './config_render.js';

export function activatePropFiles(g) {
  g.displayedPropPaths = g.assetJob.propPaths;
  selectPropFiles(g.displayedPropPaths);
}

export function prepareMapAssets(g, map, retryOrOpts = false) {
  const retry = typeof retryOrOpts === 'boolean' ? retryOrOpts : !!retryOrOpts?.retry;
  const prefetchOnly = typeof retryOrOpts === 'object' && retryOrOpts !== null && !!retryOrOpts.prefetchOnly;
  const spec = { map, quality: g.qualityLevel, touch: g.touchMode, primary: g.settings.primary };
  const tier = tierOf(spec);
  if (!prefetchOnly) applyTextureLevel(g.qualityLevel); // soldier atlas, markings and prop maps follow the preset (texture_tier.js)
  const ormK = texScale('photoOrm', g.qualityLevel);
  if (g.assetJob?.map === map && g.assetJob.tier === tier && g.assetJob.selection.ormK === ormK && !(retry && g.assetJob.failed)) {
    if (prefetchOnly) return g.assetJob;
    if (g.assetJob.prefetchOnly && !g.assetJob.noop) {
      g.assetJob.promote?.();
      return g.assetJob;
    }
    if (!g.assetJob.noop) return g.assetJob;
  }
  const props = propGroups(map, !!g.__packSession);
  const propPaths = props.flatMap(p => p.paths);
  if (prefetchOnly && !g.__packSession) {
    const noopJob = {
      map,
      tier,
      prefetchOnly: true,
      noop: true,
      ready: Promise.resolve(),
      finished: Promise.resolve(),
      settled: false,
      allSettled: false,
      failedProps: [],
      propPaths,
      selection: { map, tier, ormK, groups: [] },
      metrics: { downloadBytes: 0, downloadMs: 0, decodeMs: 0, uploadMs: 0 },
    };
    g.assetJob = noopJob;
    return noopJob;
  }
  const env = g.envAssets ||= createEnvironment(g.renderer, g.qualityLevel);
  const selection = prefetchOnly && env.planGroups ? env.planGroups(map, tier, ormK) : env.select(map, tier, ormK);
  if (env.lastTiming) { env.lastTiming.decodeMs = 0; env.lastTiming.uploadMs = 0; }
  g.__packSession?.resetStats?.();
  let complete;
  const ready = new Promise(resolve => { complete = resolve; });
  const job = {
    map,
    tier,
    prefetchOnly,
    noop: false,
    ready,
    settled: false,
    allSettled: false,
    failedProps: [],
    propPaths,
    selection,
    metrics: { downloadBytes: 0, downloadMs: 0, decodeMs: 0, uploadMs: 0 },
  };
  g.assetJob = job;
  const active = () => g.assetJob === job;
  const groups = [...selection.groups, ...props];
  if (!prefetchOnly) selectPropFiles([...job.propPaths, ...(g.displayedPropPaths || [])]);
  const prefetchedEnv = new Map();
  const prefetchedProps = new Map();
  const onSky = key => {
    const envMap = g.lighting?.refreshSky(key);
    if (envMap) {
      if (g.weather?.base) g.weather.base.envTex = envMap;
      if (g.vmScene) g.vmScene.environment = g.scene.environment;
    }
  };
  const progress = (fraction, text) => {
    if (!active()) return;
    if (job.prefetchOnly) {
      job.prefetchFraction = Math.max(job.prefetchFraction || 0, fraction);
      job.prefetchLabel = text;
      g.onPrefetchProgress?.(job);
      return;
    }
    job.fraction = Math.max(job.fraction || 0, fraction);
    job.label = text;
    g.assetProgress?.(job.fraction, text);
  };
  const finishPropsGroup = async (index, reader, step) => {
    if (reader || !g.__packSession) {
      const missing = await loadPropAssets(g.renderer, reader, groups[index].paths, step, file => {
        refreshClutterMaterials();
        flagSceneProps();
        return replacePropPreviews(g, file, placeStreamedProp);
      }, g.qualityLevel);
      job.failedProps.push(...missing);
    } else job.failedProps.push(...groups[index].paths);
  };
  let groupsFinished = false;
  const finishAllGroups = () => {
    if (groupsFinished) return;
    groupsFinished = true;
    job.settled = true;
    if (g.mapKey === map && !g.world?.userData.pendingProps?.size) g.builtWithProps = true;
    // Tablet / low: prop models of this map's groups that the built world does not place leave the GPU.
    if (g.mapKey === map && g.world && !g.world.userData.pendingProps?.size && texScale('propAux', g.qualityLevel) < 1) releaseWorldTextures(g, new Set(), propTextures());
    progress(1, 'Arena ready');
    complete();
  };
  const consume = async (name, reader, decoded) => {
    if (name.startsWith('real-')) return g.onRealPack?.(name, reader); // a map's scans (src/peak_real_loader.js)
    if (!active()) return;
    const index = groups.findIndex(group => group.name === name);
    if (index < 0) return;
    const step = decoded || (f => progress((index + f) / groups.length, 'Preparing ' + name));
    if (job.prefetchOnly) {
      if (index < selection.groups.length) {
        // Record the group only after its bitmaps are staged: promote() runs concurrently when the player
        // deploys mid-prefetch, and an entry listed while env.load(upload:false) is still decoding would be
        // uploaded (and decoded) a second time by promoteWork's early sweep.
        await env.load(groups[index], selection, reader, !!g.__packSession, onSky, step, { upload: false });
        prefetchedEnv.set(index, { reader });
      } else {
        prefetchedProps.set(index, { reader });
      }
      progress((index + 1) / groups.length, 'Prefetching ' + name);
      return;
    }
    if (index < selection.groups.length) {
      await env.load(groups[index], selection, reader, !!g.__packSession, onSky, step, { upload: true });
    } else {
      await finishPropsGroup(index, reader, step);
    }
    if (index === groups.length - 1) finishAllGroups();
  };
  let loadSettled = false;
  let promoted = false;
  let finalized = false;
  const finalize = () => {
    if (finalized) return;
    finalized = true;
    const ps = g.__packSession?.stats?.();
    if (ps) {
      job.metrics.downloadBytes = ps.bytesDownloaded || 0;
      job.metrics.downloadMs = ps.downloadMs || 0;
    }
    if (env.lastTiming) {
      job.metrics.decodeMs = env.lastTiming.decodeMs || 0;
      job.metrics.uploadMs = env.lastTiming.uploadMs || 0;
    }
    job.failed = !!(job.failedProps.length || env.stats.failed.length || g.__packSession?.snapshot().failed.length);
    job.settled = true;
    job.allSettled = true;
    complete();
  };
  const load = async () => {
    if (g.__packSession) {
      // The blocking packs (arena groups, props, vehicles, weapons) gate the match; optional packs such as
      // audio keep loading in the session after they settle and never delay the arena.
      const pending = g.__packSession.begin(spec, consume, progress, new Set([
        ...groups.map(group => group.name),
        ASSET_PACK_CONFIG.packIds.weapons, ASSET_PACK_CONFIG.packIds.vehicles,
      ]), new Set(groups.map(group => group.name)));
      pending.catch(() => {});
      await (g.__packSession.whenBlocking ? g.__packSession.whenBlocking() : pending);
    } else {
      for (const group of groups) await consume(group.name, null);
    }
  };
  const loadDone = load().finally(() => {
    loadSettled = true;
    if (!job.prefetchOnly && !promoted) finalize();
  });
  job.promote = () => {
    if (!job.prefetchOnly || promoted) return job;
    promoted = true;
    job.prefetchOnly = false;
    applyTextureLevel(g.qualityLevel);
    env.evictStale?.(selection);
    selectPropFiles([...job.propPaths, ...(g.displayedPropPaths || [])]);
    const uploaded = new Set();
    const sweepEnv = async () => {
      for (const [index, entry] of [...prefetchedEnv].sort((a, b) => a[0] - b[0])) {
        if (uploaded.has(index)) continue;
        uploaded.add(index);
        if (!active()) return;
        const step = f => progress((index + f) / groups.length, 'Preparing ' + groups[index].name);
        await env.load(groups[index], selection, entry.reader, !!g.__packSession, onSky, step, { upload: true });
      }
    };
    const promoteWork = (async () => {
      if (!active()) return;
      env.uploadStaged?.(selection, onSky);
      await sweepEnv();
      env.uploadStaged?.(selection, onSky);
      // A decode that started before promote() staged its bitmap instead of uploading it; wait for the
      // session loop to finish, upload anything left staged, and sweep the groups it recorded.
      await loadDone;
      if (!active()) return;
      env.uploadStaged?.(selection, onSky);
      await sweepEnv();
      for (const [index, entry] of [...prefetchedProps].sort((a, b) => a[0] - b[0])) {
        if (!active()) return;
        const step = f => progress((index + f) / groups.length, 'Preparing ' + groups[index].name);
        await finishPropsGroup(index, entry.reader, step);
      }
      if (loadSettled && active()) finishAllGroups();
    })();
    job.finished = Promise.all([loadDone, promoteWork]).finally(finalize);
    return job;
  };
  job.finished = job.prefetchOnly ? loadDone : loadDone.finally(finalize);
  return job;
}

export async function waitForMap(job) {
  let timer;
  try {
    await Promise.race([job.ready, new Promise(resolve => { timer = setTimeout(resolve, ASSET_PACK_CONFIG.matchWaitMs); })]);
  } finally { clearTimeout(timer); }
}

export async function waitForMatchPacks(job, capMs = ASSET_PACK_CONFIG.matchWaitMs) {
  if (!job) return;
  let timer;
  try {
    await Promise.race([
      job.finished || job.ready,
      new Promise(resolve => { timer = setTimeout(resolve, capMs); }),
    ]);
  } finally { clearTimeout(timer); }
}
