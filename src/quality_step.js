// Mid-match quality changes (main.js _perf). The automatic step-down may only touch the cheap
// switches: the post chain (pixel ratios, AO, bloom, shadows, sky detail, MSAA) plus the effect
// pools, which follow game.qualityLevel on their next update (fx.js, weather.js). Re-decoding the
// map's photo textures (asset_loading.js prepareMapAssets) is exactly what a device that is already
// dropping frames must not be asked to do mid-fight, so the smaller tier waits for the next arena
// load or a round break.
import { QUALITY, QUALITY_ORDER, RENDER } from './config_render.js';
import { TAA_TIERS } from './config_camera.js';

// a preset whose world materials carry the TAA defines (src/taa_materials.js): leaving or entering it recompiles them
const taaTier = (level) => !!TAA_TIERS[level] && !TAA_TIERS[level].own;

// The preset one step cheaper than `level`, or null at the bottom of the order.
export function nextQualityDown(level, order = QUALITY_ORDER) {
  const i = order.indexOf(level);
  return i > 0 ? order[i - 1] : null;
}

// Whether switching between two presets flips the ultra shader define, the MSAA sample count or the TAA
// material defines, which forces Metal/WebGL shader recompilation and must never run synchronously mid-fight.
export function isShaderRecompileStep(from, to) {
  const a = QUALITY[from], b = QUALITY[to];
  if (!a || !b) return false;
  return !!a.ultra !== !!b.ultra || (a.samples || 0) !== (b.samples || 0) || taaTier(from) !== taaTier(to);
}

// Everything that is cheap: the preset itself (the pools read it every frame) and the post chain.
// The texture tier is only flagged, never prepared here, and shader prewarm never runs mid-fight.
export function applyCheapQuality(game, level) {
  game.qualityLevel = level;
  game.post?.setQuality(level, { prewarm: false });
  game.textureTierStale = true;
  if (game.perf) { game.perf.t = 0; game.perf.n = 0; }
  return level;
}

// Frame-time watchdog of the automatic quality: a window of frames averaging below stepFps drops
// one preset. Ultra is governed by ultra.govern; transitions that recompile shaders are deferred.
export function perfStep(game, dt) {
  const A = RENDER.auto;
  if (
    !game.autoQuality || game.paused || !game._inMatch() ||
    (game.state && game.state !== 'live') ||
    QUALITY[game.qualityLevel]?.ultra || game.deferredQuality
  ) {
    game.perf.t = 0; game.perf.n = 0;
    return null;
  }
  if (!(dt > 0) || dt >= 0.25) return null;
  game.perf.t += dt; game.perf.n++;
  if (game.perf.t < A.window) return null;
  const fps = game.perf.n / game.perf.t;
  game.perf.t = 0; game.perf.n = 0;
  if (fps >= A.stepFps) return null;
  const level = nextQualityDown(game.qualityLevel);
  if (!level) return null;
  if (isShaderRecompileStep(game.qualityLevel, level)) {
    game.deferredQuality = level;
    game.textureTierStale = true;
    return null;
  }
  return applyCheapQuality(game, level);
}

// Late frames the GPU is behind, with the world's resolution already at its floor (src/dynres_controller.js
// takeStuck): resolution has nothing left to give, so the preset goes one step down. On Auto as perfStep does it.
// A preset the player picked himself goes at most one step below his choice, never when he asked to keep it (the
// keepQuality setting), and game.loweredFrom remembers his choice so the notice can offer it back
// (src/quality_notice.js). Returns { level, from, deferred } or null.
export function stuckStep(game) {
  if (game.paused || !game._inMatch() || (game.state && game.state !== 'live') || game.deferredQuality) return null;
  if (QUALITY[game.qualityLevel]?.ultra) return null; // ultra.govern
  const explicit = !game.autoQuality;
  if (explicit && (game.settings?.keepQuality || game.loweredFrom)) return null;
  const from = game.qualityLevel, level = nextQualityDown(from);
  if (!level) return null;
  if (explicit) game.loweredFrom = from;
  if (isShaderRecompileStep(from, level)) {
    game.deferredQuality = level;
    game.textureTierStale = true;
    return { level, from, deferred: true };
  }
  applyCheapQuality(game, level);
  return { level, from, deferred: false };
}

// Applies a deferred shader-recompiling quality drop once safely outside live combat (menu / matchEnd).
export function takeDeferredQuality(game) {
  if (!game?.deferredQuality) return null;
  const next = game.deferredQuality;
  game.deferredQuality = null;
  if (game.perf) { game.perf.t = 0; game.perf.n = 0; }
  if (next === game.qualityLevel) return null;
  game.qualityLevel = next;
  game.post?.setQuality?.(next, { prewarm: false });
  game.hud?.syncSettings?.();
  game._lastWarmedKey = null;
  return next;
}

// The deferred half: re-prepare the arena's image sets under the new tier. main.js calls this at a
// round break or from the menu; the next arena load picks the tier up on its own.
export function takeDeferredTier(game, prepare) {
  if (!game.textureTierStale) return false;
  game.textureTierStale = false;
  prepare(game);
  return true;
}
