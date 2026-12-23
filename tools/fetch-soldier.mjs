// One-off asset build: downloads the Microsoft Rocketbox "Military_Male_01" avatar (MIT licence) plus three
// motion-extracted clips, converts them from FBX to glTF and writes one compact assets/soldier.glb.
//   node tools/fetch-soldier.mjs [--work=/tmp/dir] [--keep]
// Needs network, macOS `sips` (texture resize/JPEG) and npm. Build tools (fbx2gltf, @gltf-transform/*)
// are installed into the work directory only; they are not dependencies of the game.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const work = path.resolve(opt('work', path.join(os.tmpdir(), 'rivals-soldier-build')));
const outFile = path.join(root, 'assets/soldier.glb');
const REPO = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets';
const AV = REPO + '/Avatars/Professions/Military_Male_01';
const MODEL = AV + '/Export/Military_Male_01.fbx';
// clip name -> source fbx. The root bone (Bip01) still carries the forward travel; it is removed below so the
// clips play in place, and the travel speed is printed (src/soldier_config.js uses it to stop foot sliding).
const CLIPS = {
  Idle: REPO + '/Animations/all_animations_max_motextr_static/m_idle_neutral_01.max.fbx',
  Walk: REPO + '/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx',
  Run: REPO + '/Animations/all_animations_max_motextr_xy/m_run_neutral.max.fbx',
  Sprint: REPO + '/Animations/all_animations_max_motextr_xy/m_run_fast_01.max.fbx',
};
// material name -> [texture prefix, colour size, normal size]
const TEX = {
  sm002_body: ['sm002_body', 1024, 1024, '_acu'],
  sm002_head: ['sm002_head', 512, 512, ''],
  sm002_helmet: ['sm002_helmet', 512, 512, '_acu'],
  sm002_equipment: ['sm002_equipment', 1024, 512, '_acu'],
  sm002_combat_knife: ['sm002_combat_knife', 128, 128, ''],
};
const IDLE_SECONDS = 6; // the idle take is ~11.7 s; the first 6 s loop well enough and halve the data

const run = (cmd, a, o = {}) => execFileSync(cmd, a, { stdio: ['ignore', 'pipe', 'inherit'], ...o });
async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download failed ${r.status}: ${url}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  return file;
}

function installTools() {
  const pkg = path.join(work, 'tools');
  fs.mkdirSync(pkg, { recursive: true });
  if (!fs.existsSync(path.join(pkg, 'node_modules/@gltf-transform/functions'))) {
    fs.writeFileSync(path.join(pkg, 'package.json'), '{"private":true}');
    run('npm', ['i', '--silent', '--no-audit', '--no-fund', 'fbx2gltf@0.9.7-p1', '@gltf-transform/core@4.5.1', '@gltf-transform/functions@4.5.1'], { cwd: pkg });
  }
  return createRequire(path.join(pkg, 'package.json'));
}

function fbx2gltf(req, src, dst) {
  const bin = path.join(path.dirname(req.resolve('fbx2gltf/package.json')), 'bin', os.type(), os.type() === 'Windows_NT' ? 'FBX2glTF.exe' : 'FBX2glTF');
  run(bin, ['--binary', '--input', src, '--output', dst.replace(/\.glb$/, '')]);
  return dst;
}

function jpeg(src, dst, size, quality) {
  run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality), '-z', String(size), String(size), src, '--out', dst]);
  return fs.readFileSync(dst);
}

// Remove the linear horizontal drift of the root so the loop stays in place; keep the per-frame sway.
function inPlace(name, times, vals) {
  const n = times.length, T = times[n - 1] - times[0], out = new Float32Array(vals);
  const dx = vals[3 * n - 3] - vals[0], dz = vals[3 * n - 1] - vals[2];
  for (let i = 0; i < n; i++) {
    const k = (times[i] - times[0]) / (T || 1);
    out[3 * i] -= dx * k; out[3 * i + 2] -= dz * k;
  }
  console.log(`${name}: ${T.toFixed(3)} s cycle, travel ${Math.hypot(dx, dz).toFixed(3)} m, speed ${(Math.hypot(dx, dz) / (T || 1)).toFixed(3)} m/s`);
  return out;
}

async function main() {
  fs.mkdirSync(work, { recursive: true });
  const req = installTools();
  const { NodeIO } = req('@gltf-transform/core');
  const { prune, dedup, resample } = req('@gltf-transform/functions');
  const io = new NodeIO();

  const modelGlb = fbx2gltf(req, await download(MODEL, path.join(work, 'model.fbx')), path.join(work, 'model.glb'));
  const doc = await io.read(modelGlb);
  const R = doc.getRoot();
  const nodes = new Map(R.listNodes().map((n) => [n.getName(), n]));

  // textures: FBX2glTF could not find them, so it left 1x1 placeholders; put real (downscaled) JPEGs in
  for (const mat of R.listMaterials()) {
    const t = TEX[mat.getName()];
    if (!t) continue;
    const [pre, cs, ns, variant] = t;
    const col = await download(`${AV}/Textures/${pre}_color${variant}.tga`, path.join(work, `${pre}_color.tga`));
    const nor = await download(`${AV}/Textures/${pre}_normal.tga`, path.join(work, `${pre}_normal.tga`));
    mat.getBaseColorTexture().setImage(jpeg(col, path.join(work, `${pre}_c.jpg`), cs, 82)).setMimeType('image/jpeg').setURI('');
    mat.getNormalTexture().setImage(jpeg(nor, path.join(work, `${pre}_n.jpg`), ns, 88)).setMimeType('image/jpeg').setURI('');
    // FBX Phong -> PBR guesses are glossy and half-metal; fabric and skin are dielectric and rough
    mat.setMetallicFactor(0).setRoughnessFactor(0.85);
  }
  for (const prim of R.listMeshes().flatMap((m) => m.listPrimitives())) {
    const c = prim.getAttribute('COLOR_0'); // exporter fills white vertex colours; drop them
    if (c) { prim.setAttribute('COLOR_0', null); c.dispose(); }
  }
  for (const a of R.listAnimations()) a.dispose();

  // clips: copy rotation channels (and the root's translation) onto the model's bones by name
  const buf = R.listBuffers()[0];
  for (const [name, url] of Object.entries(CLIPS)) {
    const src = await io.read(fbx2gltf(req, await download(url, path.join(work, name + '.fbx')), path.join(work, name + '.glb')));
    const anim = doc.createAnimation(name);
    for (const ch of src.getRoot().listAnimations()[0].listChannels()) {
      const tn = ch.getTargetNode().getName(), p = ch.getTargetPath();
      const dst = nodes.get(tn);
      if (!dst || !(p === 'rotation' || (p === 'translation' && tn === 'Bip01'))) continue;
      const s = ch.getSampler();
      let times = s.getInput().getArray(), vals = s.getOutput().getArray();
      const stride = p === 'rotation' ? 4 : 3;
      if (p === 'translation') vals = inPlace(name, times, vals);
      if (name === 'Idle') {
        let n = times.findIndex((t) => t > IDLE_SECONDS);
        if (n > 0) { times = times.slice(0, n); vals = vals.slice(0, n * stride); }
      }
      const inp = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buf);
      const out = doc.createAccessor().setType(stride === 4 ? 'VEC4' : 'VEC3').setArray(new Float32Array(vals)).setBuffer(buf);
      const smp = doc.createAnimationSampler().setInput(inp).setOutput(out).setInterpolation(s.getInterpolation());
      anim.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(dst).setTargetPath(p).setSampler(smp));
    }
  }
  await doc.transform(resample({ tolerance: 2e-4 }), dedup(), prune({ keepLeaves: true }));
  R.getAsset().copyright = 'Microsoft Rocketbox avatar library (MIT licence), Military_Male_01; see assets/CREDITS.md';
  // MIT asks for the notice to travel with copies; keep the full text inside the embedded file
  const lic = await (await fetch('https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/LICENSE.md')).text();
  if (!/MIT License/.test(lic)) throw new Error('Rocketbox licence text not as expected; check before shipping');
  R.getAsset().extras = { license: lic.trim() };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await io.write(outFile, doc);
  console.log('wrote', outFile, (fs.statSync(outFile).size / 1024).toFixed(0) + ' KB');
  if (!args.includes('--keep') && !opt('work')) fs.rmSync(work, { recursive: true, force: true });
}

main().catch((e) => { console.error(e); process.exit(1); });
