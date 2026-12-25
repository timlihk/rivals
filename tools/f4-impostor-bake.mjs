// Bakes a strip of views of a scanned tree (headless Chrome, tools/f4-impostor-viewer.js) and wraps it as a
// one-quad glb, so it travels as a prop (assets/props, a pack-only group) and its texture reaches the maps
// through the prop loader. The maps draw it on crossed upright planes (src/tree_impostor.js).
//   node tools/f4-impostor-bake.mjs --src=<tree.glb> --out=assets/props/f4_canopy.glb [--n=3 --size=512]
// --src is a tree cut down far enough to load (tools/f4-tree-reduce.mjs with a generous --keep).
// Needs RIVALS_GLTF_MODULES (see tools/f4-tree-reduce.mjs; sharp comes with it) and Chrome.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const src = path.resolve(opt('src')), out = path.resolve(opt('out', path.join(root, 'assets/props/f4_canopy.glb')));
const N = +opt('n', 3), SIZE = +opt('size', 512);
const req = createRequire(path.join(path.resolve(process.env.RIVALS_GLTF_MODULES || ''), 'x.js'));
const { NodeIO, Document } = req('@gltf-transform/core');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f4-impostor-'));
const res = await build({ entryPoints: [path.join(root, 'tools/f4-impostor-viewer.js')], bundle: true, format: 'iife', write: false, logLevel: 'warning' });
fs.writeFileSync(path.join(tmp, 'v.html'), '<!doctype html><html><body><script>' + res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script></body></html>');
fs.copyFileSync(src, path.join(tmp, 'tree.glb'));
const port = 9300 + Math.floor(Math.random() * 600), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-chrome-'));
const chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + port,
  '--user-data-dir=' + prof, '--no-first-run', '--allow-file-access-from-files', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = (code) => { try { chrome.kill(); } catch {} try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(code); };
let tgt;
for (let i = 0; i < 60 && !tgt; i++) { try { tgt = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!tgt) await sleep(250); }
if (!tgt) { console.error('Chrome did not start'); done(1); }
const ws = new WebSocket(tgt.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result.result.value; };
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: 'file://' + path.join(tmp, 'v.html') });
  for (let i = 0; i < 60; i++) { try { if (await ev('!!(window.__bake&&window.__bake.ready)')) break; } catch {} await sleep(250); }
  const r = await ev(`__bake.bake('tree.glb', ${N}, ${SIZE})`);
  const raw = path.join(tmp, 'raw.png'), png = path.join(tmp, 'strip.png');
  fs.writeFileSync(raw, Buffer.from(r.png.split(',')[1], 'base64'));
  // leaf green under the clear pixels, so the cut-out's edge does not filter towards black
  const sharp = req('sharp'), img = await sharp(raw).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] === 0) { img.data[i] = 60; img.data[i + 1] = 74; img.data[i + 2] = 38; }
  await sharp(img.data, { raw: img.info }).png().toFile(png);
  // one quad a metre wide; its uv spans the strip. extras: what the maps need to lay the frames out
  const doc = new Document(), buf = doc.createBuffer();
  const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
  const tex = doc.createTexture('f4_canopy').setImage(new Uint8Array(fs.readFileSync(png))).setMimeType('image/png');
  const mat = doc.createMaterial('f4_canopy').setBaseColorTexture(tex).setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true).setRoughnessFactor(0.8).setMetallicFactor(0);
  const prim = doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3])))
    .setAttribute('POSITION', acc('VEC3', new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0])))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 1, 1, 1, 1, 0, 0, 0])));
  doc.createScene('s').addChild(doc.createNode('f4_canopy').setMesh(doc.createMesh('f4_canopy').addPrimitive(prim)));
  const a = path.join(tmp, 'a.glb');
  await new NodeIO().write(a, doc);
  const cli = spawnSync('npx', ['-y', '@gltf-transform/cli@4.5.1', 'webp', a, out, '--quality', '88'], { encoding: 'utf8' });
  if (cli.status !== 0) throw new Error('webp: ' + (cli.stderr || cli.stdout).slice(-400));
  fs.copyFileSync(png, out.replace(/\.glb$/, '.preview.png'));
  process.stdout.write(`${path.basename(out)} ${fs.statSync(out).size} B, ${N} frames of ${SIZE} px, tree ${r.width.toFixed(2)} x ${r.height.toFixed(2)} m, ${r.tris} triangles baked\n`);
  done(0);
} catch (e) { console.error(String(e.message || e).slice(0, 800)); done(1); }
