// On-screen debug overlay behind ?debug, and debugInfo(): the numbers the owner reads on a real iPad
// (fps, render scale, quality preset, GPU memory estimate) plus what the structural probes need.
import { gpuMemory } from './render_mem.js';
import { QUALITY, RENDER } from './config_render.js';

const MB = (b) => (b / 1048576).toFixed(0);

// Everything the overlay and the probe tools read, as plain data. Cheap except gpuMemory, which walks
// the object graph: pass mem = false to skip it.
export function debugInfo(game, { mem = true } = {}) {
  const p = game.profile || {}, r = game.post ? game.post.ratios() : null, info = game.renderer ? game.renderer.info : null;
  const out = {
    device: { cls: p.cls, os: p.os, ipad: !!p.ipad, touch: !!p.touch, coarse: !!p.coarse, dpr: p.dpr, cssW: p.cssW, cssH: p.cssH, physicalW: p.physicalW, physicalH: p.physicalH, standalone: !!p.standalone },
    gpu: p.gpu || null,
    quality: game.qualityLevel,
    auto: !!game.autoQuality,
    fpsCap: game.fpsCap,
    scale: game.post ? game.post.scale : 1,
    ratios: r,
    drawn: game.drawn,
    frames: game.frames,
    calls: typeof game.frameCalls === 'number' ? game.frameCalls : (info ? info.render.calls : 0), // per-frame totals (main.js)
    triangles: typeof game.frameTris === 'number' ? game.frameTris : (info ? info.render.triangles : 0),
    programs: info && info.programs ? info.programs.length : 0,
    timing: { ...game.timing },
    net: { stale: game.netSync ? { ...game.netSync.stale, recent: game.netSync.stale.recent.length } : null, rejected: game.netSync ? game.netSync.rejected : 0 },
    budgetMB: RENDER.mem.budgetMB,
  };
  if (mem) {
    const m = gpuMemory(game);
    out.memory = { totalMB: m.totalMB, texturesMB: m.textures.mb, textureCount: m.textures.count, targetsMB: m.targets.mb, targetCount: m.targets.count, uploaded: m.uploaded, ids: m.textures.ids };
  }
  return out;
}

export class DebugOverlay {
  constructor(game) {
    this.game = game;
    this.t = 0; this.n = 0; this.memT = 99; this.mem = null; this.fps = 0; this.worst = 0;
    const el = document.createElement('pre');
    el.id = 'debugOverlay';
    el.style.cssText = 'position:fixed;left:8px;top:8px;z-index:80;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,Menlo,monospace;color:#cfe8ff;background:rgba(4,8,12,.72);pointer-events:none;white-space:pre;max-width:46vw';
    document.body.appendChild(el);
    this.el = el;
    this.update(0);
  }

  update(dt) {
    const g = this.game;
    this.t += dt; this.n++;
    if (dt > this.worst) this.worst = dt;
    this.memT += dt;
    if (this.memT > 2) { this.memT = 0; this.mem = gpuMemory(g); }
    if (this.t < 0.5) return;
    this.fps = this.n / this.t;
    const d = debugInfo(g, { mem: false }), m = this.mem, r = d.ratios || {};
    const gpu = d.gpu ? d.gpu.tier + ' ' + d.gpu.ms + ' ms' : 'not probed';
    const lines = [
      'fps ' + this.fps.toFixed(0) + '  worst ' + (this.worst * 1000).toFixed(0) + ' ms  cap ' + d.fpsCap,
      'quality ' + d.quality + (d.auto ? ' (auto)' : '') + '  scale ' + d.scale.toFixed(2),
      'canvas ' + r.canvasW + 'x' + r.canvasH + '  chain ' + r.chainW + 'x' + r.chainH + '  (' + (r.chainPx / 1e6).toFixed(2) + ' MP shaded)',
      'device ' + d.device.cls + ' ' + d.device.os + '  ' + d.device.cssW + 'x' + d.device.cssH + ' @' + d.device.dpr + '  gpu ' + gpu,
      'calls ' + d.calls + '  tris ' + (d.triangles / 1000).toFixed(0) + 'k  programs ' + d.programs,
      m ? 'gpu mem ~' + m.totalMB + ' MB (tex ' + m.textures.mb + ' / rt ' + m.targets.mb + ', ' + m.textures.count + '+' + m.targets.count + ')  budget ' + RENDER.mem.budgetMB + ' MB'
        : 'gpu mem measuring...',
      m && m.uploaded ? 'uploaded tex ' + m.uploaded.textures + '  geo ' + m.uploaded.geometries : '',
      'menu ' + ((d.timing.menu - d.timing.script) / 1000).toFixed(1) + ' s' + (d.timing.match ? '  match ' + ((d.timing.match - d.timing.script) / 1000).toFixed(1) + ' s' : ''),
    ];
    this.el.textContent = lines.filter(Boolean).join('\n');
    this.t = 0; this.n = 0; this.worst = 0;
  }
}

export { QUALITY };
