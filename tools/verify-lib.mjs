// Shared helpers of the verification tools:
// a headless-Chrome page over raw CDP (own profile, ephemeral debugging port, closed by the tool that opened it),
// page-side discovery of the map registry, the quality tiers and the primaries, a port pool for the relay and the
// lag proxy, and the small statistics the reports need. Kills only the processes it starts.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
export const mb = (bytes) => (Number.isFinite(bytes) ? +(bytes / 1048576).toFixed(2) : null);
export const unique = (list) => [...new Set(list.map((s) => String(s).trim()).filter(Boolean))];

// ---- command line: --key=value flags and bare words
export function parseArgs(argv = process.argv.slice(2)) {
  const flags = {}, words = [];
  for (const a of argv) {
    if (!a.startsWith('--')) { words.push(a); continue; }
    const i = a.indexOf('=');
    if (i < 0) flags[a.slice(2)] = true; else flags[a.slice(2, i)] = a.slice(i + 1);
  }
  const opt = (k, d) => (typeof flags[k] === 'string' ? flags[k] : d);
  return { flags, words, opt, has: (k) => flags[k] !== undefined };
}

// ---- statistics (null / NaN are ignored)
export function quantile(values, q) {
  const s = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (i - lo);
}
export const median = (values) => quantile(values, 0.5);
export const spread = (values) => {
  const s = values.filter((v) => Number.isFinite(v));
  return s.length > 1 ? Math.max(...s) - Math.min(...s) : 0;
};

// ---- processes started here, so that an interrupt leaves nothing behind
const children = new Set();
export function trackChild(p) { children.add(p); p.on('exit', () => children.delete(p)); return p; }
const killChildren = () => { for (const p of children) { try { p.kill('SIGKILL'); } catch { /* already gone */ } } };
process.on('exit', killChildren);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { killChildren(); process.exit(130); });

// ---- ports: a relay (and the lag proxy in front of it) must stay inside the range the spec gives the tool
export const portFree = (port) => new Promise((res) => {
  const s = net.connect({ port, host: '127.0.0.1' });
  const done = (free) => { s.destroy(); res(free); };
  s.setTimeout(500, () => done(true));
  s.on('connect', () => done(false));
  s.on('error', () => done(true));
});

// n consecutive free ports of [lo, hi]; the caller releases them again
export function portPool(lo, hi) {
  const held = new Set();
  return {
    range: [lo, hi],
    async take(n = 1) {
      for (let p = lo; p + n - 1 <= hi; p++) {
        let ok = true;
        for (let k = 0; k < n && ok; k++) if (held.has(p + k) || !(await portFree(p + k))) ok = false;
        if (!ok) continue;
        for (let k = 0; k < n; k++) held.add(p + k);
        return p;
      }
      throw new Error(`no free ${n} port(s) in ${lo}-${hi}`);
    },
    release(p, n = 1) { for (let k = 0; k < n; k++) held.delete(p + k); },
  };
}

// ---- a page: headless Chrome, raw CDP, console errors / exceptions / browser log entries collected
// bootMap: the map the page starts on (src/main.js reads it from localStorage before its first loadMap), so that a
// page can be made to boot on a map that is not the one to be measured first.
export async function openPage({ html, url = '', q = 'low', w = 1280, h = 720, query = '', bootMap = '', readyMs = 240000, label = 'page', debugPort = 0, dpr = 1, touch = false, onEvent = null, preScript = '' }) {
  // RIVALS_PROFILE=<dir>: reuse one Chrome profile (its GPU shader and pipeline caches stay warm, as for a returning
  // player); RIVALS_CHROME_ARGS: extra Chrome switches, space separated
  const prof = process.env.RIVALS_PROFILE || fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-verify-'));
  if (process.env.RIVALS_PROFILE) { fs.mkdirSync(prof, { recursive: true }); fs.rmSync(path.join(prof, 'DevToolsActivePort'), { force: true }); }
  const extra = (process.env.RIVALS_CHROME_ARGS || '').split(/\s+/).filter(Boolean);
  const proc = trackChild(spawn(CHROME, [...extra, '--headless=new', `--remote-debugging-port=${debugPort || 0}`, '--user-data-dir=' + prof, '--no-first-run',
    `--window-size=${w},${h}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-speech-api',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', 'about:blank'], { stdio: 'ignore' }));
  const errors = [], warnings = [], netFailed = [];
  let ws = null;
  const close = () => {
    try { if (ws) ws.close(); } catch { /* closed */ }
    try { proc.kill(); } catch { /* gone */ }
    if (!process.env.RIVALS_PROFILE) try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* gone */ }
  };
  let tgt = null, dport = debugPort || 0;
  for (let i = 0; i < 80 && !tgt; i++) {
    try { dport = dport || +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ }
    try { if (dport) tgt = (await (await fetch(`http://127.0.0.1:${dport}/json`)).json()).find((t) => t.type === 'page'); } catch { /* not yet */ }
    if (!tgt) await sleep(250);
  }
  if (!tgt) { close(); throw new Error(label + ': Chrome did not start'); }
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error(label + ': no DevTools socket')); });
  let id = 0;
  const pend = new Map();
  ws.onclose = () => { for (const [, p] of pend) p({ error: { message: 'socket closed' } }); pend.clear(); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); return; }
    const P = m.params || {};
    if (onEvent && m.method) onEvent(m.method, P);
    if (m.method === 'Runtime.consoleAPICalled') {
      const t = P.type, text = P.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 800);
      if (t === 'error' || t === 'assert') errors.push('console.' + t + ': ' + text);
      else if (t === 'warning') warnings.push('console.warning: ' + text);
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = P.exceptionDetails || {};
      errors.push('exception: ' + String((d.exception && d.exception.description) || d.text || '').slice(0, 800));
    } else if (m.method === 'Log.entryAdded') {
      const en = P.entry || {}, text = ('log.' + en.level + ': ' + en.text + ' ' + (en.url || '')).slice(0, 800);
      (en.level === 'error' ? errors : warnings).push(text);
    } else if (m.method === 'Network.loadingFailed') {
      const text = 'net: ' + (P.type || '?') + ' failed ' + (P.errorText || '');
      netFailed.push(text);
      (P.type === 'Document' ? errors : warnings).push(text);
    }
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error(label + ': ' + r.error.message);
    if (r.result && r.result.exceptionDetails) throw new Error(label + ' eval failed: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('Network.enable');
  if (bootMap) await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('rivals.settings', JSON.stringify({ map: ${JSON.stringify(bootMap)} })); } catch (e) {}` });
  if (preScript) await send('Page.addScriptToEvaluateOnNewDocument', { source: preScript }); // runs before the page's own scripts
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr || 1, mobile: !!touch });
  if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // url: an http page (a --packs build served locally) instead of the file
  await send('Page.navigate', { url: (url || 'file://' + html) + '?nolock&q=' + q + query });
  const t0 = Date.now();
  let ready = false;
  while (Date.now() - t0 < readyMs) {
    try { if ((await ev('!!(window.__game && window.__game.ready)')) === true) { ready = true; break; } } catch { /* reloading */ }
    await sleep(500);
  }
  if (!ready) {
    let why = '';
    try { why = String(await ev('document.getElementById("loadtext") && document.getElementById("loadtext").textContent')); } catch { /* page gone */ }
    const errs = unique(errors).slice(0, 5);
    close();
    throw new Error(label + ': page did not become ready ' + why + (errs.length ? ' | ' + errs.join(' | ') : ''));
  }
  return { label, ev, send, errors, warnings, netFailed, close, readyMs: Date.now() - t0 };
}

// poll a page-side expression until it is truthy
export async function waitFor(b, expr, ms, stepMs = 200) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if (await b.ev(expr)) return true; } catch { /* page busy */ }
    await sleep(stepMs);
  }
  return false;
}

// ---- page-side discovery: nothing here is hardcoded, the lists come from the built page
export const PAGE_MAPS = `[...document.querySelectorAll('#mapRow .opt[data-map]')].map((b) => b.dataset.map)`;
export const PAGE_PRIMARIES = `[...document.querySelectorAll('#loadoutPick .lp-tile[data-id]')].map((b) => b.dataset.id)`;
export const PAGE_MAP_INFO = `(() => { const g = __game, m = g.map; return { key: g.mapKey, large: !!m.large, spawns: m.spawnsA || [], focus: m.focus || null }; })()`;

// The tiers the settings menu of the build offers. Each one is set and the post chain fingerprinted; a name the
// build does not know falls back to its high preset (src/post.js), which shows as sameAsHigh and is reported
// (the tier is still measured: a real tier may simply share high's pipeline).
export const PAGE_TIERS = `(() => {
  const g = __game, sel = document.querySelector('select[data-k="quality"]');
  const names = sel ? [...sel.options].map((o) => o.value).filter((v) => v && v !== 'auto') : [];
  const fp = () => {
    try {
      const c = g.post.composer;
      return JSON.stringify([g.post.gtao.enabled, g.post.gtao.scale, g.post.bloom.enabled, g.post.fxaa.enabled,
        !!(g.post.ultra && g.post.ultra.on), g.lighting.sun.shadow.mapSize.x, c.renderTarget1.samples, c._pixelRatio,
        g.post.final.material.uniforms.grain.value > 0]);
    } catch (e) { return 'unreadable'; }
  };
  const before = g.qualityLevel;
  g.setSetting('quality', '__verify_probe__');
  const fallback = fp();
  const info = {};
  for (const n of names) {
    g.setSetting('quality', n);
    const f = fp();
    info[n] = { accepted: g.qualityLevel === n, sameAsHigh: f !== 'unreadable' && f === fallback, pipeline: f };
  }
  g.setSetting('quality', before);
  return { names, info, tiers: names.filter((n) => info[n].accepted) };
})()`;

// memory: JS heap comes from CDP; this is the GPU side. The game exposes no texture
// byte counter, so texBytesEst is an estimate from the textures reachable from both scenes and the composer
// (width * height * 4 bytes, 8 for half float, 4/3 with mipmaps); textures and geometries are exact counts.
export const PAGE_MEM = `(() => {
  const g = __game, r = g.renderer, info = r.info.memory;
  const exposed = [g.gpuTexBytes, g.gpuMemoryBytes, info.bytes, g.post && g.post.gpuBytes].find((v) => typeof v === 'number' && v > 0);
  const seen = new Set(); let est = 0;
  const add = (t) => {
    if (!t || !t.isTexture || seen.has(t)) return;
    seen.add(t);
    const im = t.image || {}, w = im.width || im.videoWidth || 0, h = im.height || im.videoHeight || 0;
    const bpp = t.type === 1015 ? 16 : t.type === 1016 ? 8 : 4;
    est += w * h * bpp * (t.generateMipmaps ? 4 / 3 : 1);
  };
  const walk = (root) => root.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      for (const k in m) add(m[k]);
      if (m.uniforms) for (const k in m.uniforms) add(m.uniforms[k] && m.uniforms[k].value);
    }
  });
  walk(g.scene); walk(g.vmScene);
  const c = g.post && g.post.composer;
  if (c) { add(c.renderTarget1); add(c.renderTarget2); }
  return { gpuTexBytes: exposed || null, texBytesEst: Math.round(est), textures: info.textures, geometries: info.geometries, programs: r.info.programs.length };
})()`;

export async function discover(b) {
  const maps = await b.ev(PAGE_MAPS), primaries = await b.ev(PAGE_PRIMARIES), tiers = await b.ev(PAGE_TIERS);
  if (!Array.isArray(maps) || !maps.length) throw new Error('no maps in the page (#mapRow .opt[data-map])');
  return { maps, primaries: Array.isArray(primaries) ? primaries : [], tiers: tiers.tiers, tierNames: tiers.names, tierInfo: tiers.info };
}

// ---- page-side match control, shared by the sweep and the perf suite: load a map (ms, -1 when it refused),
// an offline team match of one idle human and N bots (src/mode_tdm.js teamStart), and back to the menu
export const loadMap = (map) => `(() => {
  const g = __game, t = performance.now();
  if (g.mapKey !== ${JSON.stringify(map)}) g.loadMap(${JSON.stringify(map)});
  return g.mapKey === ${JSON.stringify(map)} ? Math.round(performance.now() - t) : -1;
})()`;
export const teamStart = (map, bots, diff = 'normal') => `(async () => {
  const g = __game; await g.ensurePool(${bots});
  const roster = [{ id: 1, n: 'YOU', team: 0, bot: 0 }];
  for (let i = 0; i < ${bots}; i++) roster.push({ id: 100 + i, n: 'BOT' + i, team: i % 2 === 0 ? 1 : 0, bot: 1, diff: '${diff}' });
  const ok = g.teamStart({ map: '${map}', roster });
  g.player.frozen = true;
  return ok && g.mapKey === '${map}';
})()`;
// The lobby's Start prepares a match behind the loading screen first (src/match_prep.js: every weapon, soldier and
// effect program is compiled and drawn once). teamStart alone skips that, so its first shots compile shaders in play,
// a freeze no player gets. Call this before teamStart in any frame-time measurement. No-op on builds without it.
export const teamPrepare = (map, bots) => `(async () => {
  const g = __game;
  if (typeof g.prepareMatch !== 'function') return null;
  g.deploying = true;
  try {
    const r = await g.prepareMatch({ map: '${map}', weather: g.weather?.key || 'clear', primary: g.settings?.primary, specials: true, poolCount: ${bots}, team: true });
    return { warmed: !!r.warmed, skipped: r.skipped };
  } finally { g.deploying = false; }
})()`;
export const teamStop = `(__game.teamStop(), 1)`;
// A scored team match begins with TEAM.startCountdown s at the spawn (src/team_countdown.js):
// wait for counting to finish before starting any fixed-time measurement window.
export const TEAM_COUNTDOWN_DONE = '!!(__game.tdm && !__game.tdm.counting)';
export const PAGE_TDM_CLOCK = '(__game.tdm && typeof __game._tdmTimeLeft === "function" ? __game._tdmTimeLeft() : null)';
export async function waitForTeamCountdown(b, timeoutMs = 20000, label = b.label || 'team match', stepMs = 200) {
  const ok = await waitFor(b, TEAM_COUNTDOWN_DONE, timeoutMs, stepMs);
  if (!ok) {
    let diag = '';
    try {
      const s = await b.ev('({ state: __game.state, mode: __game.mode, tdm: !!__game.tdm, counting: !!(__game.tdm && __game.tdm.counting), t0: __game.tdm && __game.tdm.t0, time: __game.time })');
      diag = ' ' + JSON.stringify(s);
    } catch { /* page gone */ }
    throw new Error(`${label}: team start countdown did not end within ${Math.round(timeoutMs / 1000)} s${diag}`);
  }
  return true;
}
// Manual-clock (?manual) tools step g.sim(1/60) instead of real time; advance through the countdown first.
export const simWaitCountdownExpr = (maxFrames = 1200) =>
  `for (let _cd = 0; _cd < ${maxFrames} && g.tdm && g.tdm.counting; _cd++) g.sim(1 / 60); ` +
  `if (g.tdm && g.tdm.counting) throw new Error('team start countdown did not end in ${maxFrames} frames');`;
// Sweep progress check: after the countdown ended, the match clock must have moved or a shot must have fired.
export function matchAdvanced({ clockBefore, clockAfter, shots }) {
  const clockMoved = typeof clockBefore === 'number' && typeof clockAfter === 'number' &&
    Number.isFinite(clockBefore) && Number.isFinite(clockAfter) && clockAfter < clockBefore;
  const shotsFired = typeof shots === 'number' && Number.isFinite(shots) && shots > 0;
  return { ok: clockMoved || shotsFired, clockMoved, shotsFired };
}
// shots fired in the match: the local player's and every bot this page runs (src/match_stats.js)
export const PAGE_SHOTS = `(() => { const g = __game, T = g.tdm; if (!T) return 0; let n = T.stats ? T.stats.shots : 0; for (const k in (T.shots || {})) n += (T.shots[k] && T.shots[k].sh) || 0; return n; })()`;
export const matchState = `(() => { const g = __game; return { state: g.state, map: g.mapKey, mode: g.mode,
  counting: !!(g.tdm && g.tdm.counting),
  fighters: g.roster.list.length, alive: g.roster.list.filter((c) => c.ent && c.ent.alive).length, kills: g.tdm ? g.tdm.kills.length : 0 }; })()`;
