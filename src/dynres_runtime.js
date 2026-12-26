// The per-frame side of dynamic resolution (main.js _tick): the synced GPU cost probe (src/render_probe.js) around
// a drawn frame, and the controllers it feeds. Desktop moves only the world's resolution (src/post.js
// setWorldScale) with its own controller (src/dynres_controller.js); touch profiles scale the whole chain
// (src/render_scale.js createScaleController). The preset step-down (src/quality_step.js) waits while the world
// scale still has room to fall and is not holding off (resolution gives way first, the preset second).
// Every reading is also kept for the ?perf=1 readout (game.gpuCosts: [ms of GPU, ms frame interval, world scale]), and with
// ?perf=1 the probe runs even where no controller does, so the readout can say what limits the frame.
import { RENDER } from './config_render.js';
import { DYNRES } from './config_dynres.js';
import { worldScaleAllowed, worldFloor } from './dynres_math.js';
import { estimateGpuTier } from './device_profile.js';
import { createGpuProbe } from './render_probe.js';
import { createFencePairProbe, fencePairUsable } from './gpu_fence_pair.js';
import { isCountdownActive } from './countdown_prep.js';

const GPU_COSTS_MAX = 7200; // readings kept for the readout (an hour of play at the desktop rate)

// desktop reads the paired fences (the timer query misreads on ANGLE / Metal, src/gpu_fence_pair.js); touch
// profiles keep their probe (src/render_probe.js), which their whole-chain controller was tuned on
export function makeGpuProbe(cls, gl) {
  return cls === 'desktop' && fencePairUsable(gl) ? createFencePairProbe(gl) : createGpuProbe(gl);
}

export function worldResOn(game) {
  return worldScaleAllowed({ cls: game.profile.cls, quality: game.qualityLevel, setting: game.settings.dynRes });
}

// whether this drawn frame feeds a controller (live play, not locked by ?scale=)
export function dynActive(game) {
  const live = game._inMatch() && !game.paused && !game.post.scaleLocked;
  return live && (game.profile.cls !== 'desktop' || worldResOn(game));
}

// Before the frame is drawn: start a probe every probeEvery s (live play, or always with ?perf=1 in a fight).
export function probeBefore(game, drawDt, dyn) {
  const p = game.gpuProbe;
  if (!p || !(dyn || (game.perfProbe && game._inMatch() && !game.paused))) return false;
  game._probeT += drawDt;
  const every = game.profile.cls === 'desktop' ? DYNRES.probeEvery : RENDER.scale.probeEvery;
  if (game._probeT < every || p.pending) return false;
  game._probeT = 0;
  game._probeAt = game.worldCtl ? game.worldCtl.changes : 0; // a reading taken across a level change is dropped
  return p.begin();
}

const keep = (game, ms, drawDt) => {
  const a = game.gpuCosts || (game.gpuCosts = []);
  if (a.length >= GPU_COSTS_MAX) a.shift();
  a.push([ms, drawDt * 1000, game.post ? game.post.worldScale ?? 1 : 1]);
};

// The main thread's own time in this frame: from the start of the tick (update, then the drawing) to now. A late
// frame with most of the budget spent here is the CPU's, whatever the GPU reading says.
export function busyMs(game, t0, now = performance.now()) {
  const from = game._tickT0 > 0 && game._tickT0 <= t0 ? game._tickT0 : t0;
  return Math.max(0, now - from);
}

// After the frame is drawn: close the probe, then run the controller for the frame.
export function afterDraw(game, t0, drawDt, dyn) {
  const p = game.gpuProbe;
  p?.end(t0, drawDt * 1000);
  const busy = busyMs(game, t0);
  game.busyLast = busy;
  if (!dyn) {
    const ms = game.perfProbe && p ? p.take() : null;
    if (ms > 0) keep(game, ms, drawDt);
    return;
  }
  if (game.profile.cls === 'desktop') return worldStep(game, drawDt, busy);
  const strict = isCountdownActive(game); // the match is still being set up on the CPU (src/render_scale.js)
  const s = game.scaleCtl.feed(drawDt * 1000, strict, busy);
  if (s) game.post.setScale(s);
  const ms = p ? p.take() : null;
  if (!(ms > 0)) return;
  keep(game, ms, drawDt);
  game.profile.gpu = estimateGpuTier(ms, game.post.ratios().chainPx);
  const s2 = game.scaleCtl.measure(ms, strict);
  if (s2) game.post.setScale(s2);
}

function worldStep(game, drawDt, busy = 0) {
  const c = game.worldCtl, floor = worldFloor(game.mapKey);
  const lifted = c.setFloor(floor); // a map's own floor (Peak's woodland)
  // the countdown's frames are the match being set up (programs linking, textures arriving): they say nothing
  // about the fight's frames and step nothing (a step taken there was kept for the match)
  const w = (isCountdownActive(game) ? null : c.feed(drawDt * 1000, busy)) ?? lifted;
  if (w !== null) { game.post.setWorldMap?.(game.mapKey); game.post.setWorldScale(w); }
  const cost = game.gpuProbe ? game.gpuProbe.take() : null;
  if (c.probing && game.gpuProbe?.mode === 'intervals') c.probeLost();
  else if (!c.probing && game.gpuProbe?.mode === 'fence_pair') c.expectProbe(); // no step before its first readings
  if (cost > 0) {
    keep(game, cost, drawDt);
    if (game._probeAt === c.changes) c.measure(cost); // the frame it timed was drawn at the current level
  }
  if (c.scale > floor + 1e-6 && !c.holding) { game.perf.t = 0; game.perf.n = 0; }
  if (c.takeStuck()) game._gpuStuck?.(); // late on the GPU with no level left: the preset's turn (src/quality_step.js stuckStep)
}
