// Helpers for the multi-player end-to-end tools:
//   startRelay({ html, ports: [lo, hi] }) -> { port, tmp, proc, close() }   a private copy of server.js + the page
//   openBrowser(name, { port, tmp, w, h, query, url }) -> { name, ev(expr), send(cdp, params), errors, shot(file), close() }
//       port: where the page is loaded from (the relay, or a lag proxy in front of it); query: the page's
//       query string (default ?nolock&q=low); url: load this instead (e.g. a file:// page with no relay)
//   CLICK / TYPE / SETSEL / CHECK / MODE   page-side expressions that drive the menu and lobby like a user
//   COUNT_ON / COUNT_DUMP   page-side counters of WebSocket frames and bytes, up and down, per second
//   waitFor(b, expr, ms)    poll an expression until it is truthy (false on time-out)
// Headless Chrome flags as in tools/lan-test.mjs. Kill only what these helpers started (close()); every Chrome
// and relay is also tracked by tools/child-reaper.mjs, so an exception, a time-out or a SIGTERM never leaves one.
import { spawn } from 'node:child_process';
import { stageRelayFiles } from './relay-stage.mjs';
import { track, onCleanup } from './child-reaper.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function portFree(port) {
  try { await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(300) }); return false; } catch { return true; }
}

export async function startRelay({ html, ports = [8110, 8139] }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-mp-'));
  onCleanup(() => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.copyFileSync(path.join(root, 'server.js'), path.join(tmp, 'server.js'));
  fs.copyFileSync(html, path.join(tmp, 'rivals.html'));
  stageRelayFiles(tmp, html, root);
  const span = ports[1] - ports[0] + 1, start = Math.floor(Math.random() * span);
  for (let i = 0; i < span; i++) {
    const port = ports[0] + ((start + i) % span);
    if (!(await portFree(port))) continue;
    const proc = track(spawn('node', [path.join(tmp, 'server.js'), String(port)], { stdio: 'ignore' }));
    for (let k = 0; k < 20; k++) { await sleep(150); if (!(await portFree(port))) break; }
    if (proc.exitCode !== null) continue;
    return { port, tmp, proc, close() { try { proc.kill(); } catch {} try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} } };
  }
  throw new Error('no free port in ' + ports.join('-'));
}

// Optional process cap for four-human matches on a two-browser machine. Each extra
// player gets an isolated browser context and a visible window with its own frame loop.
const sharedProcesses = [];
async function browserCommand(dport, method, params) {
  const endpoint = await (await fetch('http://127.0.0.1:' + dport + '/json/version')).json();
  const ws = new WebSocket(endpoint.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onerror = () => reject(new Error('browser debugger unavailable'));
    ws.onopen = () => ws.send(JSON.stringify({id:1,method,params}));
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id !== 1) return;
      ws.close();
      if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
    };
  });
}
let profN = 0;
export async function openBrowser(name, { port, tmp, w = 640, h = 360, query = '?nolock&q=low', url = null, meter = null }) {
  const prof = path.join(tmp, 'prof-' + name.replace(/\W/g, '') + '-' + (++profN)); // never reuse a profile (a killed Chrome leaves its lock)
  const debug = process.env.RIVALS_DEBUG_BASE ? Number(process.env.RIVALS_DEBUG_BASE) + profN - 1 : 0;
  const cap = Number(process.env.RIVALS_BROWSER_LIMIT);
  const shared = cap > 0 && sharedProcesses.length >= cap ?
    sharedProcesses.reduce((a,b) => a.count <= b.count ? a : b) : null;
  const proc = shared?.proc || spawn(CHROME, [...(process.env.RIVALS_HEADED === '1' ? ['--disable-backgrounding-occluded-windows'] : ['--headless=new']), '--remote-debugging-port=' + debug, '--user-data-dir=' + prof, '--no-first-run',
    `--window-size=${w},${h}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-speech-api',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  if (!shared) track(proc);
  let tgt, dport = shared?.dport || debug, targetId, context;
  if (shared) {
    context = (await browserCommand(dport, 'Target.createBrowserContext', {})).browserContextId;
    targetId = (await browserCommand(dport, 'Target.createTarget', {url:'about:blank', browserContextId:context, newWindow:true})).targetId;
  }
  for (let i = 0; i < 80 && !tgt; i++) {
    try { dport = dport || +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {}
    try { if (dport) tgt = (await (await fetch(`http://127.0.0.1:${dport}/json`)).json()).find((t) => t.type === 'page' && (!targetId || t.id === targetId)); } catch {}
    if (!tgt) await sleep(250);
  }
  if (!tgt) { proc.kill(); throw new Error('Chrome did not start for ' + name); }
  const ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    meter?.observe(m);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 500));
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 500));
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(name + ' eval failed: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  if (meter) await meter.enable(send);
  await send('Page.navigate', { url: url || `http://127.0.0.1:${port}/${query}` });
  for (let i = 0; i < 240; i++) { try { if ((await ev('!!(window.__game&&window.__game.ready)')) === true) break; } catch {} await sleep(500); }
  const shot = async (file) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); };
  const owner = shared || { dport, proc, count:0 };
  if (cap > 0 && !shared) sharedProcesses.push(owner);
  owner.count++;
  let closed = false;
  return { name, ev, send, errors, shot, proc, close() {
    if (closed) return;
    closed = true; ws.close();
    if (--owner.count > 0) {
      browserCommand(dport, context ? 'Target.disposeBrowserContext' : 'Target.closeTarget',
        context ? { browserContextId:context } : { targetId:tgt.id }).catch(() => {});
    } else {
      const index = sharedProcesses.indexOf(owner);
      if (index >= 0) sharedProcesses.splice(index, 1);
      proc.kill();
    }
  } };
}

// page-side expressions: a click on an element (refused when missing / disabled), a typed value, a select
// or checkbox with its change event, the menu's mode button
// (a button that asks "press again" - Quit to menu in a solo match, src/hud_quit_confirm.js - is pressed twice)
export const CLICK = (id) => `(() => { const e = document.getElementById(${JSON.stringify(id)}); if (!e) return 'missing'; if (e.disabled) return 'disabled'; e.click(); if (e.dataset.sure) e.click(); return 'ok'; })()`;
export const TYPE = (id, v) => `(() => { const e = document.getElementById(${JSON.stringify(id)}); if (!e) return 'missing'; e.focus(); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); return e.value; })()`;
export const SETSEL = (id, v) => `(() => { const e = document.getElementById(${JSON.stringify(id)}); if (!e) return 'missing'; if (e.disabled) return 'disabled'; if (![...e.options].some((o) => o.value === String(${JSON.stringify(v)}))) return 'no option ' + [...e.options].map((o) => o.value).join(','); e.value = String(${JSON.stringify(v)}); e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`;
export const CHECK = (id, on) => `(() => { const e = document.getElementById(${JSON.stringify(id)}); if (!e) return 'missing'; if (e.disabled) return 'disabled'; if (e.checked !== ${!!on}) { e.checked = ${!!on}; e.dispatchEvent(new Event('change', { bubbles: true })); } return 'ok'; })()`;
export const MODE = (m) => `(() => { const b = document.querySelector('#modeRow .opt[data-mode=${m}]'); if (!b) return 'missing'; b.click(); return 'ok'; })()`;

export async function waitFor(b, expr, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { if (await b.ev(expr)) return true; } catch {} await sleep(100); }
  return false;
}

// page side: count WebSocket frames / bytes each way while counting is on (__game.__cnt.on)
export const COUNT_ON = `(() => { const g = __game; if (g.__cnt) { g.__cnt.on = true; return 1; }
  const C = g.__cnt = { on: true, up: 0, upB: 0, down: 0, downB: 0, t0: performance.now(), types: {} };
  const tally = (d) => { if (!d) return; if (d.t === 'b' && Array.isArray(d.m)) { d.m.forEach(tally); return; } C.types[d.t] = (C.types[d.t] || 0) + 1; };
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (x) {
    if (C.on) { C.up++; C.upB += x.length; try { const m = JSON.parse(x); if (m.t === 'relay') tally(m.d); } catch (e) {} }
    if (!this.__cntWired) { this.__cntWired = true; this.addEventListener('message', (e) => { if (C.on) { C.down++; C.downB += e.data.length; } }); }
    return send.call(this, x);
  };
  return 1; })()`;
export const COUNT_RESET = `(() => { const C = __game.__cnt; Object.assign(C, { up: 0, upB: 0, down: 0, downB: 0, t0: performance.now(), types: {}, f0: __game.frames }); return 1; })()`;
export const COUNT_DUMP = `(() => { const C = __game.__cnt, s = (performance.now() - C.t0) / 1000;
  return { s: +s.toFixed(1), upHz: +(C.up / s).toFixed(1), upBps: Math.round(C.upB / s), downHz: +(C.down / s).toFixed(1), downBps: Math.round(C.downB / s), types: C.types,
    stateHz: __game.netRate ? __game.netRate.stateHz : null, fps: Math.round((__game.frames - (C.f0 || 0)) / s) }; })()`;
