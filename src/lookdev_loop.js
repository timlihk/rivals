// Frame loop of the lookdev harness. Free-running by default; with ?step the loop draws only while a counter is
// positive (__lookdev.step(n)), each frame advancing the simulation by the fixed ?dt. Effects can be frozen at an
// exact age (ctx.frozen: the simulation stops, frames still draw). Statistics for __stats() and ?bench=1.
import { Vector2 } from 'three';
import { syncCost } from './render_bench.js';
import { benchStats, pushRing } from './lookdev_stats.js';

const RING = 240, MAX_DT = 0.05, DEFAULT_DT = 1 / 60;

export function createLoop(game, ctx) {
  let running = false, counter = 0, last = performance.now();
  let intervals = [], costs = [], lastCalls = 0, lastTris = 0, lastFrameT = 0;
  const renderer = game.renderer;

  const advance = (dt) => {
    game.time += dt; game.realTime += dt;
    ctx.safe('stage update', () => ctx.impl.update?.(ctx, dt));
    ctx.safe('effects', () => {
      game.ballistics.update(dt); game.nades.update(dt); game.proj.update(dt); game.trails.update(dt); game.fx.update(dt);
    });
  };

  // The simulation alone, `secs` seconds in fixed steps (the last one shortened): an effect frozen at that age.
  const advanceBy = (secs) => {
    const h = ctx.P.dt || DEFAULT_DT;
    let left = secs;
    while (left > 1e-9) { const d = Math.min(h, left); advance(d); left -= d; }
  };

  const draw = (dt) => {
    const t0 = performance.now();
    ctx.safe('render', () => game.render(dt));
    if (ctx.P.bench) costs = pushRing(costs, syncCost(renderer, t0), RING);
    lastCalls = game.frameCalls; lastTris = game.frameTris;
    if (lastFrameT) intervals = pushRing(intervals, t0 - lastFrameT, RING);
    lastFrameT = t0;
    ctx.safe('overlay', () => ctx.ui.frame(game.camera));
    window.__frames++;
  };

  const frame = (dt) => {
    if (!ctx.frozen) advance(dt);
    draw(ctx.frozen ? 0 : dt);
  };

  const tick = (now) => {
    requestAnimationFrame(tick);
    const real = Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
    last = now;
    if (!running || document.hidden || game.contextLost) return;
    if (ctx.P.step !== null) { if (counter <= 0) return; counter--; }
    frame(ctx.P.dt || real);
  };
  requestAnimationFrame(tick);

  return {
    // n frames before the stage counts as ready (shader compile, soldier asset, weapon raise), fixed step
    async warm(n) {
      for (let i = 0; i < n; i++) {
        frame(ctx.P.dt || DEFAULT_DT);
        await new Promise((r) => requestAnimationFrame(() => r()));
      }
    },
    start() { running = true; counter = Math.max(0, ctx.P.step || 0); },
    // step mode: n more frames; free mode: draws n frames at once (a script's way to force a fresh frame)
    step(n = 1) {
      const k = Math.max(0, Math.floor(n));
      if (ctx.P.step !== null) { counter += k; return window.__frames + counter; }
      for (let i = 0; i < k; i++) frame(ctx.P.dt || DEFAULT_DT);
      return window.__frames;
    },
    advanceBy,
    stats() {
      const gl = renderer.getContext(), info = renderer.info;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const size = renderer.getDrawingBufferSize(new Vector2());
      return {
        stage: ctx.stage, map: ctx.mapKey, cam: ctx.view.current()?.id || null, tier: game.qualityLevel,
        gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        buffer: [size.x, size.y], dpr: renderer.getPixelRatio(), frames: window.__frames, frozen: ctx.frozen,
        frame: benchStats(intervals), cost: ctx.P.bench ? benchStats(costs) : null,
        calls: lastCalls, tris: lastTris, programs: info.programs ? info.programs.length : null,
        textures: info.memory.textures, geometries: info.memory.geometries,
        exposure: +renderer.toneMappingExposure.toFixed(4), errors: window.__errors.length,
        info: ctx.safe('info', () => ctx.impl.info?.(ctx)) || null,
      };
    },
  };
}
