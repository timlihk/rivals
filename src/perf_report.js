// Opt-in on-device performance readout: open the page with ?perf=1 and, after a match, a plain panel shows the
// load phase times, the frame times of the fight (average, 1 % low, frames over 25 and 50 ms), the quality tier
// and the internal resolution, with a Copy button, so real iPad numbers can be reported. Without the flag
// installPerfReport returns at once and nothing here runs: no wrapper, no listener, no per-frame work.
// The recorder wraps a few game methods from outside (the deploy, the arena build, the frame) and keeps the
// drawn-frame intervals of the fight in a preallocated array, so it allocates nothing per frame.
import { BUILD } from './lobby.js';
import { reportText, worstFrames } from './perf_report_text.js';
import { injectPerfReportCss } from './perf_report_css.js';
import { worldScaleStats, limitVerdict } from './perf_world.js';

// buildMs: a call to ensureArena / loadMap shorter than this built nothing (the arena was already there)
export const PERF_REPORT = { maxFrames: 36000, worst: 5, minFrames: 30, param: 'perf', buildMs: 5 };

export const perfWanted = (search) => new URLSearchParams(search || '').get(PERF_REPORT.param) === '1';

const inFight = (st) => st === 'countdown' || st === 'live' || st === 'roundEnd';

function wrap(g, name, before, after) {
  const f = g[name];
  if (typeof f !== 'function') return;
  g[name] = function wrapped(...args) {
    before?.();
    try { return f.apply(this, args); } finally { after?.(); }
  };
}

function recorder(g) {
  const now = () => performance.now();
  const rec = { marks: { nav: 0 }, gaps: new Float32Array(PERF_REPORT.maxFrames), at: new Float32Array(PERF_REPORT.maxFrames), ws: new Float32Array(PERF_REPORT.maxFrames), n: 0, t0: 0, lastDraw: 0, drawn: 0, map: '', mode: '', gpu0: 0 };
  const m = rec.marks;
  const deploy = () => { m.deploy = now(); m.arenaStart = m.arenaEnd = m.arena = m.live = undefined; rec.n = 0; rec.lastDraw = 0; };
  wrap(g, 'startMatch', deploy);
  wrap(g, 'teamStart', deploy);
  // the arena build after a deploy: the first build (ensureArena) or a map change (loadMap), outermost call only
  let depth = 0, t1 = 0;
  const enter = () => { if (depth++ === 0) t1 = now(); };
  const leave = () => {
    if (--depth !== 0 || !m.deploy || m.arenaStart !== undefined) return;
    const t = now();
    if (t - t1 > PERF_REPORT.buildMs) { m.arenaStart = t1; m.arenaEnd = t; }
  };
  wrap(g, 'ensureArena', enter, leave);
  wrap(g, 'loadMap', enter, leave);
  const frame = g._frame;
  g._frame = (ts) => {
    frame(ts);
    const st = g.state;
    if (m.menu === undefined && st === 'menu') m.menu = now();
    if (g.drawn === rec.drawn) return;
    rec.drawn = g.drawn;
    const t = now();
    if (m.deploy && m.arena === undefined && !g.menuScene && inFight(st)) m.arena = t;
    if (m.deploy && m.live === undefined && st === 'live') { m.live = t; rec.t0 = t; rec.map = g.mapKey; rec.mode = g.mode; rec.gpu0 = g.gpuCosts ? g.gpuCosts.length : 0; }
    if (st === 'live' && !g.paused && !document.hidden && rec.lastDraw && rec.n < PERF_REPORT.maxFrames) {
      rec.gaps[rec.n] = t - rec.lastDraw; rec.at[rec.n] = (t - rec.t0) / 1000; rec.ws[rec.n] = g.post ? g.post.worldScale ?? 1 : 1; rec.n++;
    }
    rec.lastDraw = st === 'live' ? t : 0;
  };
  return rec;
}

function snapshot(g, rec) {
  const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  const marks = { ...rec.marks, html: nav ? nav.responseEnd : undefined, script: g.timing && g.timing.script };
  const frames = Array.from(rec.gaps.subarray(0, rec.n)), times = Array.from(rec.at.subarray(0, rec.n));
  const ratios = g.post && g.post.ratios ? g.post.ratios() : {};
  const scales = Array.from(rec.ws.subarray(0, rec.n)), gpu = (g.gpuCosts || []).slice(rec.gpu0);
  return {
    build: BUILD, when: new Date().toISOString(), ua: navigator.userAgent, device: g.profile ? g.profile.cls : '?',
    tier: g.qualityLevel, autoQuality: !!g.autoQuality, fpsCap: g.fpsCap, dpr: window.devicePixelRatio || 1,
    canvas: [ratios.canvasW || 0, ratios.canvasH || 0], chain: [ratios.chainW || 0, ratios.chainH || 0],
    scale: ratios.scale ?? 1, map: rec.map || g.mapKey, mode: rec.mode || g.mode, marks, frames,
    worstFrames: worstFrames(frames, times, PERF_REPORT.worst),
    world: worldScaleStats(frames, scales), worldMode: worldMode(g), worldNow: g.post ? g.post.worldScale ?? 1 : 1,
    limit: limitVerdict(gpu, frames, 1000 / (g.fpsCap || 60)),
  };
}

// whether the desktop world scale ran in this fight, or why not
function worldMode(g) {
  if (!g.profile || g.profile.cls !== 'desktop') return 'n/a (touch device: whole-frame scale)';
  if (g.post && g.post.scaleLocked) return `fixed by ?scale= (${g.post.worldScale})`;
  if (g._worldResOn && g._worldResOn()) return 'dynamic';
  if (g.settings && g.settings.dynRes !== 'on') return 'off (Picture > Resolution: Always full)';
  return `off (not used on ${g.qualityLevel})`;
}

async function copyText(text, note) {
  try {
    await navigator.clipboard.writeText(text);
    note.textContent = 'Copied';
  } catch (e) {
    note.textContent = 'Select the text and copy it';
  }
}

function panel() {
  injectPerfReportCss();
  const el = document.createElement('div');
  el.id = 'perfReport';
  el.innerHTML = '<pre></pre><div class="pr-row"><button type="button" data-k="copy">Copy</button><button type="button" data-k="close">Close</button><span class="pr-note"></span></div>';
  document.body.appendChild(el);
  const pre = el.querySelector('pre'), note = el.querySelector('.pr-note');
  for (const b of el.querySelectorAll('button')) {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (b.dataset.k === 'copy') copyText(pre.textContent, note); else el.classList.remove('on');
    });
  }
  return { show(text) { pre.textContent = text; note.textContent = ''; el.classList.add('on'); } };
}

// g: the game, before its init() runs. Shows the readout when a fight with enough frames ends.
export function installPerfReport(g, search = typeof location !== 'undefined' ? location.search : '') {
  if (!perfWanted(search)) return null;
  const rec = recorder(g);
  let view = null, was = '';
  const watch = () => {
    const st = g.state;
    if (inFight(was) && !inFight(st) && rec.n >= PERF_REPORT.minFrames) {
      view ||= panel();
      view.show(reportText(snapshot(g, rec)));
    }
    was = st;
  };
  setInterval(watch, 250);
  g.perfReport = { text: () => reportText(snapshot(g, rec)) }; // also for tools/loadhitch.mjs
  return g.perfReport;
}
