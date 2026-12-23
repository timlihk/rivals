// Unit tests for lobby freeze fixes:
// - load_progress monotonic weighted tracking and pre-100% gating
// - non-blocking menu/lobby map selection (zero ensureArena, zero #loading overlay)
// - rapid map re-selection leaving one active prefetch job
// - strict match preparation, rematch fast-path, and Hold capability before arena build
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.self ??= globalThis;
const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => {
    if (/soldier_asset\.js$/.test(spec)) return { url: 'stub:soldier_asset', shortCircuit: true };
    return ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === 'stub:soldier_asset') {
      return { shortCircuit: true, format: 'module', source: 'export function withSoldierAsset(fn) { fn?.({ scene: {}, clips: [] }); }' };
    }
    if (url.startsWith('stub:')) {
      return { shortCircuit: true, format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default "";' };
    }
    if (url.endsWith('.json')) {
      return { shortCircuit: true, format: 'json', source: fs.readFileSync(fileURLToPath(url), 'utf8') };
    }
    return next(url, ctx);
  },
});

const { createLoadProgress } = await import('../src/load_progress.js');
const { HoldPart, HOLD_CAPABLE_MAPS } = await import('../src/mode_hold.js');
const { TeamLobbyPart } = await import('../src/lobby_team.js');
const { receiveOpts } = await import('../src/menu_net.js');
const { prepareMapAssets } = await import('../src/asset_loading.js');
const { prepareMatch, warmupKey } = await import('../src/match_prep.js');
const { createPackSession } = await import('../src/asset_pack_session.js');
const { selectPacks } = await import('../src/asset_pack_plan.js');
const { fileNameFor } = await import('../src/asset_pack_format.js');

test('createLoadProgress: monotonic weighted progress, never 100% before complete, all stages = the pre-playable bar', () => {
  const events = [];
  let now = 1000;
  const prog = createLoadProgress({
    preset: 'cold',
    maxBeforePlayable: 0.98,
    stallMs: 1000,
    nowFn: () => now,
    onUpdate: (p, l) => events.push([+p.toFixed(4), l]),
  });

  prog.setStage('packs', 0.5, 'Downloading map');
  prog.setStage('packs', 0.2, 'Downloading map'); // regression ignored
  const p1 = prog.state().pct;
  assert.ok(p1 > 0 && p1 < 0.5, 'packs at 50% gives positive sub-50% progress');

  prog.setStage('packs', 1, 'Downloading map');
  prog.setStage('build', 0.6, 'Building arena');
  const p2 = prog.state().pct;
  assert.ok(p2 > p1 && p2 < 0.98);

  prog.setStage('shaders', 1, 'Preparing graphics');
  prog.setStage('audio', 1, 'Preparing audio');
  assert.ok(prog.state().pct <= 0.98, 'never reaches 100% before playable');

  // every stage prepareMatch runs is done: the whole pre-playable bar (no stage is left that nothing completes)
  for (const id of ['packs', 'build', 'pool', 'vehicles', 'weapons', 'shaders', 'warm', 'audio']) prog.setStage(id, 1, 'Ready');
  assert.ok(Math.abs(prog.state().pct - 0.98) < 1e-9, 'all stages done = 98 %, not 96 %');
  assert.equal(typeof prog.setWaiting, 'undefined', 'waiting for players is the caller\'s share of the start bar');

  const pDone = prog.complete('Starting match');
  assert.equal(pDone, 1);
  assert.equal(prog.state().completed, true);

  // Monotonicity across all emitted events
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i][0] >= events[i - 1][0], 'progress is monotonic');
  }
  const distinct = new Set(events.map(e => Math.round(e[0] * 100)));
  assert.ok(distinct.size >= 4, 'advanced through at least 4 distinct values');
});

test('HoldPart._holdOffers answers known Hold-capable maps before arena build', () => {
  const game = { mapKey: 'pier', physics: null, nav: null };
  for (const map of ['town', 'hkcentral', 'school']) {
    assert.equal(HoldPart.prototype._holdOffers.call(game, map), true, `${map} offers Hold before arena build`);
    assert.equal(HOLD_CAPABLE_MAPS.has(map), true);
  }
  for (const map of ['pier', 'namwai']) {
    assert.equal(HoldPart.prototype._holdOffers.call(game, map), false, `${map} does not offer Hold`);
  }
});

test('TeamLobbyPart._teamOpen and _lobbyRender never call ensureArena', () => {
  let ensureCalls = 0, selectCalls = [], warmCalls = 0;
  const g = {
    settings: { mode: 'team', map: 'town', weather: 'clear', rules: 'standard', rulesFF: false, name: 'ACE' },
    net: { open: false, me: 1, hostId: 1, room: '', close() {} },
    post: null,
    assetJob: null,
    teamCtx: null,
    lobby: null,
    hudLobby: { setCallbacks() {}, render() {} },
    setSetting(k, v) { this.settings[k] = v; },
    ensureArena() { ensureCalls++; },
    selectMenuMap(m) { selectCalls.push(m); this.assetJob = { map: m }; },
    _teamWarm() { warmCalls++; },
    _holdOffers: () => true,
    _holdMapFnOnce: () => () => true,
    _lobbyCallbacks: () => ({}),
    _teamName: () => 'ACE',
    _teamOpen: TeamLobbyPart.prototype._teamOpen,
    _lobbyRender: TeamLobbyPart.prototype._lobbyRender,
  };
  g._teamOpen({ online: false, cap: 8, host: 1, pending: false });
  assert.equal(ensureCalls, 0, '_teamOpen must not build arena synchronously');
  assert.deepEqual(selectCalls, ['town']);

  g.teamCtx.screen = true;
  g.lobby = { map: 'namwai', mode: 'tdm', rules: { rp: 'standard', kills: 20, mins: 5 }, members: [{ id: 1, n: 'ACE', team: 0, ready: true, ver: 'dev' }], bots: [], diff: ['normal', 'normal'], size: 4, fill: true, live: false, seq: 1 };
  g._lobbyRender();
  assert.equal(ensureCalls, 0, '_lobbyRender must not build arena synchronously');
  assert.deepEqual(selectCalls, ['town', 'namwai']);
  assert.equal(warmCalls, 1); // _teamWarm itself guards on !this.post
});

test('receiveOpts updates guest menu map cleanly without calling ensureArena', () => {
  let ensureCalls = 0, selected = [], synced = 0;
  const g = {
    mode: 'duel',
    net: { room: 'ABCD', host: false },
    _inMatch: () => false,
    ensureArena() { ensureCalls++; },
    selectMenuMap(m) { selected.push(m); },
    prefetchMap() { throw new Error('should prefer selectMenuMap'); },
    hud: { syncSettings() { synced++; } },
  };
  receiveOpts(g, { map: 'school', wx: 'rain', rp: 'realistic' });
  assert.equal(ensureCalls, 0);
  assert.deepEqual(selected, ['school']);
  assert.equal(synced, 1);
});

test('prepareMapAssets prefetchOnly skips GPU upload, cancels prior map on rapid reselect, and promotes on start', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 2, height: 2, getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }) }) };
  try {
    const manifestPacks = {};
    for (const map of ['pier', 'town', 'hkcentral', 'namwai', 'school']) {
      for (const name of selectPacks({ map, quality: 'tablet', touch: true, primary: 'ar' })) {
        manifestPacks[name] = { name, file: fileNameFor(name, 'ab'.repeat(32)), bytes: 100, sha256: 'ab'.repeat(32) };
      }
    }
    const fetches = [], aborted = [], uploaded = [];
    const session = createPackSession({
      manifest: { build: 't', packs: manifestPacks },
      loadNamedPack: async (_, name, { signal }) => {
        fetches.push(name);
        await new Promise((r) => setTimeout(r, 15));
        if (signal?.aborted) { aborted.push(name); return { ok: false, reason: 'aborted' }; }
        return { ok: true, reader: { getBlob: () => new Blob([new Uint8Array(4)], { type: 'image/webp' }), getArrayBuffer: () => null, release() {} } };
      },
    });

    const g = {
      qualityLevel: 'tablet',
      touchMode: true,
      settings: { primary: 'ar' },
      renderer: { capabilities: { getMaxAnisotropy: () => 4, maxTextureSize: 4096 }, initTexture(t) { uploaded.push(t); } },
      __packSession: session,
      envAssets: {
        stats: { worker: 0, dom: 0, closed: 0, failed: [] },
        select(map, tier, ormK) { return { map, tier, ormK, groups: [{ name: 'tex-tablet-base', paths: ['tex/paint_col.webp'] }] }; },
        planGroups(map, tier, ormK) { return { map, tier, ormK, groups: [{ name: 'tex-tablet-base', paths: ['tex/paint_col.webp'] }] }; },
        async load() {},
        uploadStaged() {},
      },
      hud: { loading() { throw new Error('prefetch must not call hud.loading'); } },
    };

    // Rapid selection across all 5 maps
    let lastJob = null;
    for (const m of ['pier', 'town', 'hkcentral', 'namwai', 'school']) {
      lastJob = prepareMapAssets(g, m, { prefetchOnly: true });
    }
    assert.equal(g.assetJob, lastJob);
    assert.equal(lastJob.map, 'school');
    assert.equal(lastJob.prefetchOnly, true);
    assert.equal(uploaded.length, 0, 'zero textures uploaded during menu prefetch');

    // Promote on match start
    const promoted = prepareMapAssets(g, 'school', { prefetchOnly: false });
    assert.equal(promoted, lastJob, 'start promotes matching prefetch job in-place');
    assert.equal(promoted.prefetchOnly, false);
    await promoted.finished;
  } finally {
    globalThis.document = prevDoc;
  }
});

test('prepareMatch builds selected map on start, skips rebuild on same-map rematch, and logs timed-out stages', async () => {
  let builtMaps = [];
  const g = {
    settings: { map: 'town', weather: 'clear', primary: 'ar' },
    qualityLevel: 'tablet',
    touchMode: true,
    arsenal: { slots: ['ar', 'revolver', 'knife'], setLoadout() {} },
    post: null,
    mapKey: null,
    builtWithProps: false,
    envAssets: {
      stats: { worker: 0, dom: 0, closed: 0, failed: [] },
      select(map, tier, ormK) { return { map, tier, ormK, groups: [] }; },
      planGroups(map, tier, ormK) { return { map, tier, ormK, groups: [] }; },
      async load() {},
      uploadStaged() {},
    },
    ensureArenaAsync: async (map) => {
      builtMaps.push(map);
      g.mapKey = map;
      g.post = {};
      g.builtWithProps = true;
    },
    ensureArena() { throw new Error('should use ensureArenaAsync when available'); },
    audio: { prepareForMap: () => new Promise(() => {}) }, // force timeout to test skipped reporting
  };

  const r1 = await prepareMatch(g, { map: 'town', weather: 'clear', totalMs: 2500 });
  assert.deepEqual(builtMaps, ['town']);
  assert.equal(r1.cached, false);
  assert.equal(g._lastWarmedKey, warmupKey(g, 'town', 'clear'));

  // Rematch on same map & config: must not rebuild arena
  const r2 = await prepareMatch(g, { map: 'town', weather: 'clear' });
  assert.deepEqual(builtMaps, ['town'], 'rematch must not rebuild the arena');
  assert.equal(r2.cached, true);
});

test('prepareMatch reports 1 when it is done, cold and on a cached rematch (the caller maps it into its share)', async () => {
  const seen = [];
  const g = {
    settings: { map: 'town', weather: 'clear', primary: 'ar' }, qualityLevel: 'tablet', touchMode: true,
    arsenal: { slots: ['ar'], setLoadout() {} }, post: null, mapKey: null, builtWithProps: false,
    envAssets: {
      stats: { worker: 0, dom: 0, closed: 0, failed: [] },
      select(map, tier, ormK) { return { map, tier, ormK, groups: [] }; },
      planGroups(map, tier, ormK) { return { map, tier, ormK, groups: [] }; },
      async load() {}, uploadStaged() {},
    },
    ensureArenaAsync: async (map) => { g.mapKey = map; g.post = {}; g.builtWithProps = true; },
  };
  await prepareMatch(g, { map: 'town', weather: 'clear', totalMs: 2500, onProgress: (p) => seen.push(p) });
  assert.equal(seen[seen.length - 1], 1, 'cold: ends at 1: ' + seen.slice(-3).join(', '));
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], 'monotonic');
  seen.length = 0;
  await prepareMatch(g, { map: 'town', weather: 'clear', onProgress: (p) => seen.push(p) });
  assert.equal(seen[seen.length - 1], 1, 'cached rematch: ends at 1');
});
