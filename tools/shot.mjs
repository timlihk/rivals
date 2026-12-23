// Headless-Chrome screenshot / scripting harness for RIVALS (no dependencies; raw CDP).
//   node tools/shot.mjs <steps.json> [--out=dir] [--html=rivals.html] [--q=ultra] [--w=1600] [--h=900]
//     [--extra=touch&lang=zh] (more page parameters) [--fmt=png] (lossless, for pixel comparisons)
// steps.json: [{ "js": "<expression evaluated in page>", "wait": <ms>, "shot": "<name>" }, ...]
// The page is opened with ?nolock so no pointer lock is needed. Useful hooks in the page:
//   __game (Game instance), __game.setSetting('map','pier'), __game.startMatch(),
//   __game.player / __game.bot / __game.arsenal / __game.input.btn[0|2] / __game.input.keys
// Each run uses its own port and Chrome profile, so several runs can go in parallel.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const stepsFile = args.find((a) => !a.startsWith('--'));
if (!stepsFile) { console.error('usage: node tools/shot.mjs steps.json [--out=dir] [--html=file]'); process.exit(2); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const html = path.resolve(opt('html', path.join(root, 'rivals.html')));
const out = path.resolve(opt('out', path.join(root, 'shots')));
const W = +opt('w', 1600), H = +opt('h', 900), Q = opt('q', 'ultra'), EXTRA = opt('extra', ''), FMT = opt('fmt', 'jpeg');
fs.mkdirSync(out, { recursive: true });
const port = +opt('port', 9300 + Math.floor(Math.random() * 600));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-chrome-'));
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run',
  `--window-size=${W},${H}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-speech-api',
  '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = (code) => { try { chrome.kill(); } catch {} try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} process.exit(code); };

let tgt;
for (let i = 0; i < 60 && !tgt; i++) {
  try { tgt = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
  if (!tgt) await sleep(250);
}
if (!tgt) { console.error('Chrome did not start'); done(1); }
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  else if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + JSON.stringify(m.params.exceptionDetails).slice(0, 600));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 600);
  return r.result.result.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'file://' + html + '?nolock&q=' + Q + (EXTRA ? '&' + EXTRA : '') });
let ready = false;
for (let i = 0; i < 240 && !ready; i++) { ready = (await ev('!!(window.__game&&window.__game.ready)')) === true; if (!ready) await sleep(500); }
console.log('ready:', ready, 'state:', await ev('window.__game&&window.__game.state'), 'loadtext:', await ev('document.getElementById("loadtext")?.textContent'));
const steps = JSON.parse(fs.readFileSync(stepsFile, 'utf8'));
for (const st of steps) {
  if (st.js) console.log('js>', JSON.stringify(await ev(st.js)));
  if (st.wait) await sleep(st.wait);
  if (st.shot) {
    const png = FMT === 'png', file = path.join(out, st.shot + (png ? '.png' : '.jpg'));
    const r = await send('Page.captureScreenshot', png ? { format: 'png' } : { format: 'jpeg', quality: 88 });
    fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    console.log('shot', file);
  }
}
const errs = logs.filter((l) => /^(error|EXCEPTION)/.test(l));
console.log('console errors:', errs.length); for (const l of errs.slice(0, 15)) console.log('  ' + l);
done(ready ? 0 : 1);
