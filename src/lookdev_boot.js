// Look-development harness. Loaded only when the page URL has ?show=<stage> (one dynamic import
// in src/main.js); a normal game start never runs any of this. It boots the real arena of &map= through the
// game's own code (assets, lighting rig, sky, fog, shadows, GI bake, post chain and quality tier of a match),
// replaces the map's geometry with the stage's through the real loadMap path, and then draws frames itself
// (game.manual) so a script can step them deterministically. Page globals: __ready, __frames, __errors,
// __fatal, __stats(), __lookdev (set / step / shoot / explode / plan / cams / list).
import { mapKey } from './maps.js';
import { prepareMapAssets, waitForMap } from './asset_loading.js';
import { parseLookdevParams, mergeLookdev } from './lookdev_params.js';
import { resolveStage } from './lookdev_registry.js';
import { STAGE_IMPL } from './lookdev_stages.js';
import { mulberry32 } from './lookdev_stats.js';
import { createUi } from './lookdev_ui.js';
import { pierMaterials } from './pier_materials.js';
import { swapWorld, hideOpponent } from './lookdev_world.js';
import { createView } from './lookdev_view.js';
import { createLoop } from './lookdev_loop.js';
import { captureErrors, makeSafe } from './lookdev_errors.js';

const READY_TIMEOUT_MS = 30000;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
async function until(test, ms, what) {
  const t0 = performance.now();
  while (!test()) {
    if (performance.now() - t0 > ms) throw new Error('lookdev: timed out waiting for ' + what);
    await nextFrame();
  }
}

// Runs synchronously from the import's promise, i.e. before game.init() creates the renderer: the quality tier
// and the random seed are in place before anything is built.
export function installLookdev(game, search = location.search) {
  const P = parseLookdevParams(search);
  const errors = captureErrors();
  const ctx = { game, P, errors, safe: makeSafe(errors), stage: null, view: null, frozen: false };
  window.__ready = false; window.__frames = 0; window.__errors = errors; window.__fatal = null;
  if (P.seed !== null) Math.random = mulberry32(P.seed);
  if (P.q) { game.settings.quality = P.q; game.qualityLevel = P.q; game.autoQuality = false; }
  game.manual = true; // the game's own frame loop stands still; lookdev_loop.js draws
  boot(ctx).catch((e) => {
    window.__fatal = String((e && e.stack) || e);
    console.error('lookdev: boot failed', window.__fatal);
  });
  return ctx;
}

async function boot(ctx) {
  const { game, P } = ctx;
  await until(() => game.ready && game.renderer, READY_TIMEOUT_MS * 4, 'the game');
  const st = resolveStage(P.show);
  if (st.fallback) console.warn('lookdev: unknown stage "' + st.asked + '", showing ' + st.name);
  ctx.stage = st.name;
  ctx.ui = createUi(game, ctx);
  const key = mapKey(P.map);
  ctx.mapKey = key;
  game.settings.map = key; game.settings.weather = P.weather; game.settings.primary = P.w; // not saved
  const job = prepareMapAssets(game, key, true);
  await waitForMap(job);
  game.ensureArena(key);
  game.state = 'lookdev';
  hideOpponent(game);
  const impl = STAGE_IMPL[st.name];
  ctx.impl = impl;
  if (impl.world) swapWorld(game, key, (b, M, D) => impl.world(ctx, b, key === 'pier' ? pierMaterials(M) : M, D));
  ctx.view = createView(game, ctx);
  ctx.safe('setup', () => impl.setup?.(ctx));
  ctx.view.reset();
  ctx.loop = createLoop(game, ctx);
  installGlobals(ctx);
  await ctx.loop.warm(P.warm);
  await until(() => !impl.ready || ctx.safe('ready', () => impl.ready(ctx)) !== false, READY_TIMEOUT_MS, 'the ' + st.name + ' stage assets');
  await ctx.loop.warm(2);
  ctx.loop.start();
  window.__ready = true;
}

function installGlobals(ctx) {
  const { game } = ctx;
  window.__stats = () => ctx.loop.stats();
  window.__lookdev = {
    get params() { return ctx.P; },
    get stage() { return ctx.stage; },
    set(patch) {
      const { state, rejected } = mergeLookdev(ctx.P, patch);
      const before = ctx.P;
      ctx.P = state;
      ctx.view.onParams(before, state);
      ctx.safe('params', () => ctx.impl.onParams?.(ctx, before, state));
      return { ok: rejected.length === 0, rejected, cam: ctx.view.current().id };
    },
    step: (n = 1) => ctx.loop.step(n),
    frames: () => window.__frames,
    cams: () => ctx.view.list().map((c) => ({ id: c.id, note: c.note || '', sheet: c.sheet !== false })),
    plan: () => (ctx.impl.plan ? ctx.impl.plan(ctx) : ctx.view.list().filter((c) => c.sheet !== false).map((c) => ({ cam: c.id }))),
    act: (a) => ctx.safe('act', () => ctx.impl.act?.(ctx, a)),
    shoot: (o) => ctx.safe('shoot', () => ctx.impl.act?.(ctx, { shoot: o || {} })),
    explode: (o) => ctx.safe('explode', () => ctx.impl.act?.(ctx, { explode: o || {} })),
    list: (kind) => ctx.safe('list', () => ctx.impl.list?.(ctx, kind)) || [],
    game,
  };
}
