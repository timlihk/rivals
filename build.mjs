// Bundles src/main.js (plus three.js) into src/index.html and writes one
// self-contained rivals.html next to this script.
//   node build.mjs          -> minified rivals.html
//   node build.mjs --dev    -> unminified (readable) rivals.html
//   node build.mjs --out=some/other/path.html
//   node build.mjs --packs --out=preview/packs.html
//        writes the page plus sibling packs/pack-*.bin and embeds the manifest.
//        --packs never writes the repository-root rivals.html.
//   --sidecars / --no-sidecars: force writing or skipping .br (q11) and .gz sidecars.
//        By default, sidecars are written only for release outputs (root rivals.html and release/*).
//   --lookdev / --no-lookdev: force including or stripping dev-only ?show= lookdev stages.
//        By default, lookdev is included in dev/preview builds and stripped from minified release outputs.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';
import { packInts } from './src/packed_ints.js';
import { denseEncode } from './src/dense_bytes.js';
import { BUILD_REV } from './src/build_id.js';
import { PHOTO_GROUPS, PHOTO_CHANNELS, PROP_GROUPS, activePropGroups, activePropFiles, activeSkyKeys } from './src/asset_pack_groups.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const LOADERS = {
  '.jpg': 'dataurl', '.jpeg': 'dataurl', '.png': 'dataurl', '.webp': 'dataurl',
  '.glb': 'binary', '.hdr': 'binary', '.bin': 'binary',
};
const VEHICLE_IDS = Object.freeze(['boxtruck', 'estate', 'hatch', 'pickup', 'sedan', 'van']);
const WEAPON_IDS = Object.freeze(['ak12', 'benelli', 'm4a1', 'm82', 'mp7', 'python', 'qbu203', 'qbz191', 'r700', 'scarl', 'w1300']);

export function minuteStamp(date = new Date()) {
  return date.toISOString().slice(5, 16).replace(/[-:]/g, '').replace('T', '-');
}

export function canonicalPacks(packs) {
  const out = {};
  const keys = Object.keys(packs || {}).sort();
  for (const key of keys) {
    const entry = packs[key];
    out[key] = { name: entry.name, file: entry.file, bytes: entry.bytes, sha256: entry.sha256 };
  }
  return out;
}

/** First 8 hex chars of the packs object. The build field is not an input. */
export function packsIdentityHash(packs) {
  return createHash('sha256').update(JSON.stringify(canonicalPacks(packs))).digest('hex').slice(0, 8);
}

export function stampFor(date, packs) {
  const minute = minuteStamp(date);
  if (!packs) return minute;
  return minute + '-' + packsIdentityHash(packs);
}

/** The recorded sound pack: every MP3 of assets/audio_pack (src/audio_pack.js reads `audio_pack/<key>.mp3`). */
export function audioPackFiles(base = root) {
  return fs.readdirSync(path.join(base, 'assets', 'audio_pack')).filter(name => name.endsWith('.mp3')).sort().map(name => 'audio_pack/' + name);
}

export function vehiclePackFiles() {
  return VEHICLE_IDS.map((id) => 'vehicles/' + id + '.glb');
}

export function weaponPackFiles() {
  const files = [];
  for (const id of WEAPON_IDS) {
    files.push('weapons_real/' + id + '.glb', 'weapons_real/' + id + '_lod.glb', 'weapons_real/' + id + '.json');
  }
  return files;
}

/**
 * Default builds still write rivals.html. --packs defaults to preview/packs.html
 * and refuses the repository root page so other workers' single-file builds stay put.
 */
export function resolveBuildOut({ packs, outArg, root: base }) {
  const dir = base || root;
  if (!packs) return outArg ? path.resolve(outArg) : path.join(dir, 'rivals.html');
  const out = outArg ? path.resolve(outArg) : path.join(dir, 'preview', 'packs.html');
  if (path.resolve(out) === path.resolve(dir, 'rivals.html')) {
    throw new Error('--packs refuses to write the repository rivals.html');
  }
  return out;
}

export function isReleaseOut(out, base = root) {
  const resolvedOut = path.resolve(out);
  const resolvedRoot = path.resolve(base || root);
  if (resolvedOut === path.join(resolvedRoot, 'rivals.html')) return true;
  const rel = path.relative(resolvedRoot, resolvedOut);
  return rel === 'release' || rel.startsWith('release' + path.sep);
}

export function shouldWriteSidecars({ out, root: base = root, argv = [] }) {
  const forceOn = argv.includes('--sidecars');
  const forceOff = argv.includes('--no-sidecars');
  if (forceOn && forceOff) throw new Error('--sidecars and --no-sidecars cannot be used together');
  if (forceOn) return true;
  if (forceOff) return false;
  return isReleaseOut(out, base);
}

export function shouldIncludeLookdev({ out, root: base = root, argv = [] }) {
  const forceOn = argv.includes('--lookdev');
  const forceOff = argv.includes('--no-lookdev');
  if (forceOn && forceOff) throw new Error('--lookdev and --no-lookdev cannot be used together');
  if (forceOn) return true;
  if (forceOff) return false;
  if (argv.includes('--dev')) return true;
  return !isReleaseOut(out, base);
}

export function runningAsCli() {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
}

function filesIn(dir, ext) {
  return fs.readdirSync(path.join(root, 'assets', dir)).filter(name => name.endsWith(ext)).sort().map(name => dir + '/' + name);
}

function embeddedBytes(file) {
  const bytes = fs.readFileSync(path.join(root, 'assets', file));
  // These meshes are already inflated on load. A smaller DEFLATE block table suits their vertex data.
  return (file.startsWith('props/') || file === 'soldier.glb') ? gzipSync(bytes, { level: 9, memLevel: 7 }) : bytes;
}

// A data module's exports as source text: tables of integers (flat, or rows of them) become packed strings
// with the stride that packs smallest, everything else stays a literal.
export function packModule(mod) {
  const ints = (a) => Array.isArray(a) && a.length > 8 && a.every((v) => Number.isSafeInteger(v) && Math.abs(v) < 2 ** 30);
  let out = "import { unpackInts as U } from './packed_ints.js';\n";
  for (const [name, value] of Object.entries(mod)) {
    const rows = Array.isArray(value) && value.length > 8 && value.every(ints), flat = ints(value);
    let best = null;
    if (rows || flat) for (const stride of [0, 1, 2, 3, 4]) {
      const s = packInts(value, stride, rows);
      if (!best || s.length < best[0].length) best = [s, stride];
    }
    out += 'export const ' + name + ' = ' + (best ? '/* @__PURE__ */ U(' + JSON.stringify(best[0]) + ',' + best[1] + ',' + (rows ? 1 : 0) + ')' : JSON.stringify(value)) + ';\n';
  }
  return out;
}

// Style-sheet text without the spaces after ; : { } , and before { }, and without indentation.
export const leanCss = (t) => (t.includes('://') || /["'][^"'\n]*[;:{},] /.test(t) ? t
  : t.replace(/([;:{},]) +/g, '$1').replace(/ +([{}])/g, '$1').replace(/\n\s+/g, '\n'));

export function embeddedAssetFiles(embed = true) {
  const skies = activeSkyKeys();
  const files = embed ? [
    ...filesIn('tex', '.webp'),
    ...skies.map(k => 'sky/' + k + '.webp'),
    ...activePropFiles(),
    ...skies.map(k => 'tablet/sky/' + k + '.webp'),
    ...filesIn('tablet/tex', '_nor.webp'),
  ] : [];
  files.push('soldier.glb', 'soldier_faces.webp', ...filesIn('hands', '.webp'), ...filesIn('menu', '.webp'), ...filesIn('fx', '.webp'));
  return files;
}

export function packAssetPlan() {
  const plan = [];
  for (const group of activePropGroups()) {
    plan.push({ name: 'props-' + group, files: PROP_GROUPS[group].map(k => 'props/' + k + '.glb'), subdir: '' });
  }
  for (const tier of ['full', 'tablet']) {
    const subdir = tier === 'tablet' ? 'tablet' : '';
    for (const key of activeSkyKeys()) {
      plan.push({ name: 'sky-' + tier + '-' + key, files: ['sky/' + key + '.webp'], subdir });
    }
    for (const [group, keys] of Object.entries(PHOTO_GROUPS)) {
      const files = keys.flatMap(k => Object.keys(PHOTO_CHANNELS).map(c => 'tex/' + k + '_' + c + '.webp'));
      plan.push({ name: 'tex-' + tier + '-' + group, files, subdir });
    }
  }
  return plan;
}

function pageFrom(js, embed = false, build = '') {
  // Let V8 compile the bundled functions at load time. Team play enters
  // hundreds of cold functions in a single tick. Other engines see a comment.
  const safe = '\n//# allFunctionsCalledOnLoad\n' + js.replace(/<\/script/gi, '<\\/script');
  const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/<style>[^]*?<\/style>/g, (t) => t.split('\n').map(leanCss).join('\n'));
  const files = embeddedAssetFiles(embed);
  // The single-file page carries every map's files and sits near its size budget: it writes them seven bits to a
  // character (src/dense_bytes.js, 8/7 of the bytes where base64 is 4/3). The packs page keeps base64, which
  // compresses about 1 % smaller in transfer and whose page is a quarter of the size.
  const text = embed ? denseEncode : (bytes) => bytes.toString('base64');
  const nodes = files.map(file => '<script type="application/octet-stream" id="asset-' + file + '">' +
    text(embeddedBytes(!embed && WEAPON_IDS.includes(path.basename(file, '.webp')) && file.startsWith('menu/')
      ? 'menu/service/' + path.basename(file) : file)) + '</script>').join('\n');
  // The build stamp, read back by /info (server.js and the edge worker) so a stale page can tell a new
  // version is served. Near the head, before the inline styles and assets, so a bounded read finds it.
  const meta = build ? '\n<meta name="build" content="' + build + '">' : '';
  return tpl.replace('<script>/*__BUNDLE__*/', () => nodes + '<script>/*__BUNDLE__*/').replace('/*__BUNDLE__*/', () => safe).replace('<head>', () => '<head>' + meta);
}

function bundleOptions(entryPoints, stamp, minify, plugins, metafile = false, lookdev = true) {
  const options = {
    entryPoints,
    bundle: true,
    metafile,
    minify,
    format: 'iife',
    target: 'es2020',
    write: false,
    legalComments: 'none',
    charset: 'utf8',
    define: { __BUILD__: JSON.stringify(stamp), __KTX2_TRIAL__: 'false', __LOOKDEV__: JSON.stringify(!!lookdev) },
    loader: LOADERS,
    logLevel: 'warning',
  };
  // Shader text ships without its GLSL comments and indentation, and the HUD style sheets without the
  // spaces round their punctuation: page-size budget.
  const leanShaders = {
    name: 'lean-shaders',
    setup(b) {
      // Trim indentation in the two upstream post shaders. Preserve credits and the GLSL hooks.
      b.onLoad({ filter: /[/\\](FXAA|Output)Shader\.js$/ }, args => ({
        contents: fs.readFileSync(args.path, 'utf8').replace(/`[^`]*`/g,
          shader => shader.replace(/^[ \t]+/gm, '').replace(/\n{2,}/g, '\n')
            .replace(/([(,]) +/g, '$1').replace(/ +\)/g, ')')), loader: 'js',
      }));
      b.onLoad({ filter: /[/\\]src[/\\][a-z0-9_]+\.js$/ }, (args) => {
        const css = /_css\.js$/.test(args.path);
        const tight = /[/\\](hk_(cladding|surface|sky|materials|life|light|facade)|soldier_(team|cloth)_shader)\.js$/.test(args.path); // Also remove spaces around GLSL operators in these shaders.
        const lean = (t) => { const u = t.replace(/[ \t]*\/\/[^\n`]*/g, '').replace(/\n[ \t]+/g, '\n').replace(/\n{2,}/g, '\n');
          return tight ? u.replace(/([;,{}()=*]) +/g, '$1').replace(/ +([=*{}()])/g, '$1')
            .split('\n').map((l, i, all) => l + (/[;{}]$/.test(l) && l[0] !== '#' && (all[i + 1] || '#')[0] !== '#' ? '' : '\n')).join('').replace(/\n$/, '') : u; };
        return { contents: fs.readFileSync(args.path, 'utf8').replace(/`[^`]*`/g, (t) => (css ? leanCss(t)
          : /\b(void|float|vec[234])\b/.test(t) && !t.includes('://') ? lean(t) : t)), loader: 'js' };
      });
    },
  };
  // The generated map data ships with its integer tables packed into strings (src/packed_ints.js).
  const packedData = {
    name: 'packed-map-data',
    setup(b) {
      b.onLoad({ filter: /[/\\]assets[/\\]maps[/\\].*_data\.js$/ }, async (args) => ({ contents: packModule(await import(pathToFileURL(args.path).href)), resolveDir: path.join(root, 'src'), loader: 'js' }));
    },
  };
  options.plugins = [...(plugins || []), ...(minify ? [leanShaders, packedData] : []), {
    name: 'embedded-menu-model',
    setup(b) {
      b.onLoad({ filter: /[/\\]soldier\.glb$/ }, () => ({
        contents: "import {takeEmbeddedBytes} from './asset_embed.js'; import {gunzipSync} from 'three/addons/libs/fflate.module.js'; export default gunzipSync(takeEmbeddedBytes('soldier.glb'));",
        resolveDir: path.join(root, 'src'), loader: 'js',
      }));
    },
  }];
  return options;
}

// The geometry worker (src/geo_worker.js: hand fits and AO bake off the main thread) as one script, handed to the
// page bundle as the string constant __GEO_WORKER__ (src/geo_worker_host.js starts it from a Blob).
async function geoWorkerCode(minify) {
  // the worker's code uses three's maths classes only: take them from three's sources, not the whole library
  const mathOnly = { name: 'three-math-only', setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: 'three-math', namespace: 'three-math' }));
    b.onLoad({ filter: /.*/, namespace: 'three-math' }, () => ({ resolveDir: root, loader: 'js',
      contents: ['Matrix3', 'Matrix4', 'Quaternion', 'Vector3'].map((k) => `export { ${k} } from 'three/src/math/${k}.js';`).join('\n') }));
  } };
  const r = await build({ entryPoints: [path.join(root, 'src/geo_worker.js')], bundle: true, minify, format: 'iife', target: 'es2020',
    write: false, legalComments: 'none', charset: 'utf8', logLevel: 'warning', plugins: [mathOnly] });
  return JSON.stringify(r.outputFiles[0].text);
}

async function buildSingle(out, argv) {
  const minify = !argv.includes('--dev');
  const meta = argv.find(arg => arg.startsWith('--metafile='));
  const stamp = minuteStamp();
  const options = bundleOptions(
    [path.join(root, 'src/main.js')],
    stamp,
    minify,
    null,
    !!meta,
    shouldIncludeLookdev({ out, root, argv }),
  );
  options.define.__GEO_WORKER__ = await geoWorkerCode(minify);
  const result = await build(options);
  if (meta) fs.writeFileSync(meta.slice('--metafile='.length), JSON.stringify(result.metafile));
  const html = pageFrom(result.outputFiles[0].text, true, stamp + '-' + BUILD_REV);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  writePage(out, html, shouldWriteSidecars({ out, root, argv }));
  console.log('built', out, (Buffer.byteLength(html) / 1024 / 1024).toFixed(2) + ' MB', Buffer.byteLength(html) + ' bytes');
}

// Write each representation atomically. The page is published after its sidecars.
export function writePage(out, html, sidecars = true) {
  const bytes = Buffer.from(html);
  const parts = sidecars ? [
    // Quality 11 costs a few seconds at build time and saves ~174 KB over quality 6 on the 7 MB page.
    ['.br', brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })],
    ['.gz', gzipSync(bytes, { level: 6 })], ['', bytes],
  ] : [['', bytes]];
  if (!sidecars) {
    for (const suffix of ['.br', '.gz']) fs.rmSync(out + suffix, { force: true });
  }
  for (const [suffix, body] of parts) {
    const tmp = out + suffix + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, out + suffix);
  }
}

function packPlugins(manifest) {
  const boot = path.join(root, 'src/asset_pack_boot.js');
  const main = path.join(root, 'src/main.js');
  const body = 'import * as packBoot from ' + JSON.stringify(boot) + ';\nimport ' + JSON.stringify(main) + ';\nvoid packBoot;\n';
  return [{
    name: 'packwire',
    setup(b) {
      b.onResolve({ filter: /^packwire:entry$/ }, () => ({ path: 'packwire:entry', namespace: 'packwire' }));
      b.onLoad({ filter: /.*/, namespace: 'packwire' }, () => ({ contents: body, resolveDir: path.join(root, 'src') }));
      b.onResolve({ filter: /asset_pack_manifest\.js$/ }, () => ({ path: 'asset_pack_manifest.js', namespace: 'packmanifest' }));
      b.onLoad({ filter: /.*/, namespace: 'packmanifest' }, () => ({
        contents: 'export const PACK_MANIFEST = ' + JSON.stringify(manifest) + ';\n',
        loader: 'js',
      }));
    },
  }];
}

async function onePack(name, files, outDir, assetRoot = path.join(root, 'assets')) {
  const { packAssets } = await import('./tools/pack-assets.mjs');
  const { ASSET_PACK_CONFIG } = await import('./src/asset_pack_format.js');
  const packed = await packAssets({ name, root: assetRoot, files, outDir });
  if (!(packed.entry.bytes < ASSET_PACK_CONFIG.maxPackBytes)) {
    throw new Error('pack ' + name + ' exceeds the 25 MiB limit');
  }
  console.log('pack', packed.entry.name, packed.entry.file, packed.entry.bytes);
  return packed.entry;
}

function publishManifest(packDir, manifest) {
  const dest = path.join(packDir, 'manifest.json');
  const prev = path.join(packDir, 'manifest.prev.json');
  const tmp = path.join(packDir, 'manifest.json.tmp');
  fs.writeFileSync(tmp, JSON.stringify(manifest) + '\n');
  if (fs.existsSync(dest)) {
    const st = fs.lstatSync(dest);
    if (st.isSymbolicLink()) throw new Error('refusing to replace a symlinked manifest');
    if (st.isFile()) fs.renameSync(dest, prev);
  }
  fs.renameSync(tmp, dest);
}

async function buildPacks(out, argv) {
  const packDir = path.join(path.dirname(out), 'packs');
  fs.mkdirSync(packDir, { recursive: true });
  const vehicles = await onePack('vehicles', vehiclePackFiles(), packDir);
  const weapons = await onePack('weapons', weaponPackFiles(), packDir);
  const audio = await onePack('audio', audioPackFiles(), packDir);
  const entries = { vehicles, weapons, audio };
  for (const spec of packAssetPlan()) {
    const dir = path.join(root, 'assets', spec.subdir);
    entries[spec.name] = await onePack(spec.name, spec.files, packDir, dir);
  }
  // The Peak pilot's scanned surfaces and photographed sky (optional packs, src/peak_real_loader.js).
  const { realPacks } = await import('./tools/peakreal/packs.mjs');
  Object.assign(entries, await realPacks(root, packDir, onePack));
  const encoded = argv.find(arg => arg.startsWith('--ktx2-dir='));
  if (encoded) {
    const { textureTrialPacks } = await import('./tools/texture-ktx2-packs.mjs');
    Object.assign(entries, await textureTrialPacks(path.resolve(encoded.slice('--ktx2-dir='.length)), packDir, onePack));
  }
  const packs = canonicalPacks(entries);
  const stamp = stampFor(new Date(), packs);
  const manifest = { build: stamp, packs };
  const minify = !argv.includes('--dev');
  const meta = argv.find(arg => arg.startsWith('--metafile='));
  const options = bundleOptions(['packwire:entry'], stamp, minify, packPlugins(manifest), !!meta, shouldIncludeLookdev({ out, root, argv }));
  options.define.__KTX2_TRIAL__ = JSON.stringify(!!encoded);
  options.define.__GEO_WORKER__ = await geoWorkerCode(minify);
  const result = await build(options);
  if (meta) fs.writeFileSync(meta.slice('--metafile='.length), JSON.stringify(result.metafile));
  const html = pageFrom(result.outputFiles[0].text, false, stamp + '-' + BUILD_REV);
  publishManifest(packDir, manifest);
  writePage(out, html, shouldWriteSidecars({ out, root, argv }));
  console.log('built', out, (Buffer.byteLength(html) / 1024 / 1024).toFixed(2) + ' MB', 'stamp', stamp);
}

async function run(argv) {
  const packs = argv.includes('--packs');
  const outArg = argv.find((a) => a.startsWith('--out='));
  const out = resolveBuildOut({ packs, outArg: outArg ? outArg.slice('--out='.length) : '', root });
  if (packs) await buildPacks(out, argv);
  else await buildSingle(out, argv);
}

if (runningAsCli()) {
  run(process.argv).catch((err) => {
    const message = err && err.message ? err.message : 'build failed';
    process.stderr.write('build: ' + message + '\n');
    process.exitCode = 1;
  });
}
