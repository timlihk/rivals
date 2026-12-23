// DOM of the lookdev harness: hides the game's HUD and menus (?nohud, on by default), draws the labels of a stage
// as small tags projected from 3D anchors (never in the scene, so they cannot change the lighting), and the
// ?bench=1 panel (GPU, buffer, tier, frame times, draw calls, triangles, programs, textures, errors).
import { Vector3 } from 'three';

const CSS = `
body.lookdev-nohud > :not(#game):not(.lookdev-ui):not(script):not(style) { display: none !important; }
.lookdev-ui { position: fixed; inset: 0; pointer-events: none; z-index: 50; font: 11px/1.25 ui-monospace, Menlo, monospace; }
.lookdev-tag { position: absolute; transform: translate(-50%, -100%); color: #f2f2ee; background: rgba(12,14,16,0.72);
  padding: 2px 5px; border-radius: 3px; white-space: nowrap; }
.lookdev-tag small { display: block; color: #b9c0c6; font-size: 10px; }
.lookdev-bench { position: absolute; left: 8px; top: 8px; color: #e8e8e0; background: rgba(8,10,12,0.78); padding: 6px 8px;
  border-radius: 4px; white-space: pre; font-size: 12px; }`;

const LABEL_DIST = 14, BENCH_EVERY_MS = 500;
const _v = new Vector3();

export function createUi(game, ctx) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  if (ctx.P.nohud) document.body.classList.add('lookdev-nohud');
  const root = document.createElement('div');
  root.className = 'lookdev-ui';
  document.body.appendChild(root);
  let labels = [], bench = null, benchT = 0;

  const label = (text, sub, pos, maxDist = LABEL_DIST) => {
    const el = document.createElement('div');
    el.className = 'lookdev-tag';
    el.textContent = text;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
    root.appendChild(el);
    labels = [...labels, { el, pos, maxDist }];
  };

  const placeLabels = (camera) => {
    const w = window.innerWidth, h = window.innerHeight;
    const hide = ctx.view && ctx.view.current() && ctx.view.current().labels === false;
    for (const l of labels) {
      _v.set(l.pos[0], l.pos[1], l.pos[2]);
      const d = _v.distanceTo(camera.position);
      _v.project(camera);
      const on = !hide && d < l.maxDist && _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05;
      l.el.style.display = on ? '' : 'none';
      if (on) { l.el.style.left = ((_v.x + 1) / 2 * w).toFixed(1) + 'px'; l.el.style.top = ((1 - _v.y) / 2 * h).toFixed(1) + 'px'; }
    }
  };

  const fmt = (s) => (s && s.n ? `avg ${s.avg}  median ${s.median}  p99 ${s.p99}  worst ${s.worst}  (n ${s.n})` : 'n/a');
  const drawBench = () => {
    if (!bench) { bench = document.createElement('div'); bench.className = 'lookdev-bench'; root.appendChild(bench); }
    const s = ctx.loop.stats();
    bench.textContent = [
      `LOOKDEV ${s.stage} / ${s.cam}   map ${s.map}   tier ${s.tier}`,
      `GPU ${s.gpu}`,
      `buffer ${s.buffer[0]}x${s.buffer[1]}  dpr ${s.dpr}  exposure ${s.exposure}`,
      `frame ms   ${fmt(s.frame)}`,
      `synced ms  ${fmt(s.cost)}   (render + GPU finish, no frame cap)`,
      `calls ${s.calls}  tris ${s.tris}  programs ${s.programs}  textures ${s.textures}  geometries ${s.geometries}`,
      `errors ${s.errors}`,
    ].join('\n');
  };

  return {
    label,
    clearLabels() { for (const l of labels) l.el.remove(); labels = []; },
    frame(camera) {
      placeLabels(camera);
      if (!ctx.P.bench) { if (bench) { bench.remove(); bench = null; } return; }
      const now = performance.now();
      if (now - benchT > BENCH_EVERY_MS) { benchT = now; drawBench(); }
    },
  };
}
