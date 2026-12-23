// Renders every game sound through the real audio graph in headless Chrome (OfflineAudioContext, see
// tools/audio-harness.js) and measures it: peak / RMS / K-weighted loudness, crest, DC, clipping, attack
// and decay times, band split, stereo balance; writes a spectrogram PNG and a WAV per scene.
//   node tools/audio-check.mjs [--only=substr] [--out=preview/audio] [--refs]
// --refs also downloads four CC0 field recordings (Freesound previews) and measures them the same way,
// as a yardstick for what real gunshots near / far look like. Uses CDP port 8161 (8161-8169 are AUDIO's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { analyse, spectrogramPng, writeWav, readWav } from './audio-analysis.mjs';
import { SCENES } from './audio-scenes.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(opt('out', path.join(root, 'preview/audio')));
const only = opt('only', '');
const PORT = +opt('port', 8161);
fs.mkdirSync(path.join(out, 'spec'), { recursive: true });
fs.mkdirSync(path.join(out, 'wav'), { recursive: true });

const bundle = await build({ entryPoints: [path.join(root, 'tools/audio-harness.js')], bundle: true, write: false, format: 'iife', target: 'es2020', logLevel: 'warning' });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-audiocheck-'));
const page = path.join(tmp, 'harness.html');
fs.writeFileSync(page, '<!doctype html><meta charset="utf-8"><body><script>' + bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(tmp, 'prof'), '--no-first-run', '--mute-audio', '--disable-speech-api',
  '--autoplay-policy=no-user-gesture-required', 'file://' + page], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = (code) => { try { chrome.kill(); } catch {} try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(code); };

let tgt;
for (let i = 0; i < 60 && !tgt; i++) {
  try { tgt = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {}
  if (!tgt) await sleep(250);
}
if (!tgt) { console.error('Chrome did not start'); done(1); }
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result.result.value;
};
for (let i = 0; i < 40 && !(await evaluate('!!window.harnessReady')); i++) await sleep(250);

const f32 = (b) => { const u = Buffer.from(b, 'base64'); return new Float32Array(u.buffer, u.byteOffset, u.length / 4); };
const report = [];
const row = (name, m, extra = '') => console.log([name.padEnd(30), String(m.peakDb).padStart(6), String(m.lufs).padStart(6), String(m.crestDb).padStart(5), String(m.attackMs).padStart(4), String(m.t20Ms ?? '-').padStart(5), String(m.t40Ms ?? '-').padStart(5), String(m.centroidHz).padStart(6),
  `${m.bands.sub}/${m.bands.low}/${m.bands.mid}/${m.bands.high}/${m.bands.air}`.padStart(15), String(m.balanceDb).padStart(6), String(m.clipRuns).padStart(3), String(m.dc).padStart(8), extra].join(' '));
console.log('scene                           peak   LUFS* crest atk   T20   T40  centr  sub/lo/mid/hi/air   bal clip       dc  notes');
for (const sc of SCENES) {
  if (only && !sc.name.includes(only)) continue;
  const res = await evaluate(`renderScene(${JSON.stringify(sc)})`);
  const L = f32(res.l), R = f32(res.r);
  const m = analyse([L, R], res.sr);
  const mono = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) mono[i] = (L[i] + R[i]) / 2;
  spectrogramPng(path.join(out, 'spec', sc.name + '.png'), mono, res.sr, Math.min(sc.dur, sc.view || sc.dur));
  writeWav(path.join(out, 'wav', sc.name + '.wav'), res.sr, [L, R]);
  const s = res.stats;
  report.push({ name: sc.name, note: sc.note || '', metrics: m, stats: s });
  row(sc.name, m, `v${s.maxVoices} n${s.maxNodes}${s.dropped ? ' drop' + s.dropped : ''}${s.stolen ? ' steal' + s.stolen : ''} ${s.callMs.toFixed(2)}ms/call`);
}

if (args.includes('--refs')) {
  const REFS = {
    'ref-ar15-near': 'https://cdn.freesound.org/previews/427/427598_3094998-hq.mp3',
    'ref-9mm-15m-range': 'https://cdn.freesound.org/previews/377/377789_4817223-hq.mp3',
    'ref-rifle-15m-forest': 'https://cdn.freesound.org/previews/410/410552_7707368-hq.mp3',
    'ref-distant-open-field': 'https://cdn.freesound.org/previews/85/85571_1188748-hq.mp3',
  };
  const { execFileSync } = await import('node:child_process');
  for (const [name, url] of Object.entries(REFS)) {
    const dir = fs.mkdtempSync(path.join(tmp, 'ref-')), mp3 = path.join(dir, 'a.mp3'), wav = path.join(dir, 'a.wav');
    fs.writeFileSync(mp3, Buffer.from(await (await fetch(url)).arrayBuffer()));
    execFileSync('lame', ['--quiet', '--decode', mp3, wav]);
    const w = readWav(wav);
    // first loud event only: 3 s from 50 ms before the peak
    let pk = 0, pi = 0; for (let i = 0; i < w.chans[0].length; i++) { const a = Math.abs(w.chans[0][i]); if (a > pk) { pk = a; pi = i; } }
    const s0 = Math.max(0, pi - Math.round(0.05 * w.sr)), seg = w.chans.map((c) => c.slice(s0, s0 + 3 * w.sr));
    const m = analyse(seg, w.sr);
    spectrogramPng(path.join(out, 'spec', name + '.png'), seg[0], w.sr, 1.5);
    report.push({ name, note: url, metrics: m });
    row(name, m, 'real recording');
  }
}
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log('\nLUFS* = K-weighted loudness over the active part (ungated, not EBU-compliant). T20/T40: ms from the peak to -20 / -40 dB. bands: % of energy <80 / 80-300 / 300-2k / 2-6k / >6k Hz. bal: L/R dB.');
console.log('wrote', path.join(out, 'report.json'), 'and spec/*.png, wav/*.wav');
ws.close();
done(0);
