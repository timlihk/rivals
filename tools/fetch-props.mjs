// Reproduces the 3D prop models in assets/props/ from Poly Haven (CC0).
//   node tools/fetch-props.mjs                 -> every prop
//   node tools/fetch-props.mjs --keys=barrel_blue,tyre
// Needs network access and npx (runs @gltf-transform/cli once per step; no project dependency).
// Downloads the 1k glTF (+ .bin + JPEG textures), then: weld -> simplify -> resize -> WebP -> prune,
// and writes one self-contained .glb per prop plus the props section of assets/CREDITS.md.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'assets/props');
const CACHE = process.env.RIVALS_ASSET_CACHE || path.join(os.tmpdir(), 'rivals-prop-cache');
const API = 'https://api.polyhaven.com';
const CLI = ['-y', '@gltf-transform/cli@4.5.1'];
const keys = process.argv.find((a) => a.startsWith('--keys='))?.slice(7).split(',');

// key: output name; ratio/error: meshoptimizer simplify target; tex: texture edge in px.
export const PROPS = [
  { key: 'barrel_blue', id: 'barrel_03', ratio: 1, error: 0.001, tex: 512 },
  { key: 'barrel_red', id: 'Barrel_01', ratio: 0.6, error: 0.001, tex: 512 },
  { key: 'barrier', id: 'concrete_road_barrier', ratio: 0.01, error: 0.01, tex: 512 },
  { key: 'tyre', id: 'old_tyre', ratio: 0.22, error: 0.01, tex: 512 },
  { key: 'car_covered', id: 'covered_car', ratio: 0.25, error: 0.004, tex: 1024 },
  { key: 'wine_barrel', id: 'wine_barrel_01', ratio: 0.2, error: 0.004, tex: 512 },
  { key: 'shutter', id: 'rollershutter_door', ratio: 1, error: 0.001, tex: 512 },
  { key: 'lifebuoy', id: 'lifebuoy', ratio: 0.1, error: 0.01, tex: 512 },
  { key: 'buoy', id: 'ocean_buoy', ratio: 0.12, error: 0.01, tex: 512 },
  { key: 'jerrycan', id: 'metal_jerrycan_green', ratio: 0.08, error: 0.01, tex: 512 },
  { key: 'cement_bag', id: 'cement_bag', ratio: 1, error: 0.001, tex: 512 },
  // world-detail pass: sparse vegetation and street clutter (alpha-cut leaves are drawn double-sided)
  { key: 'weed', id: 'weed_plant_02', ratio: 0.12, error: 0.02, tex: 512 },
  { key: 'shrub', id: 'shrub_04', ratio: 0.12, error: 0.01, tex: 512 },
  { key: 'trashbag', id: 'trashbag', ratio: 0.3, error: 0.01, tex: 256 },
  { key: 'rock', id: 'rock_09', ratio: 0.06, error: 0.02, tex: 512 },
  // Round 7, The Peak: granite boulders for the fallen blocks at the rock toes (pack-only group 'f4peak')
  { key: 'f7_boulder_a', id: 'namaqualand_boulder_04', ratio: 0.014, error: 0.02, tex: 1024 },
  { key: 'f7_boulder_b', id: 'namaqualand_boulder_03', ratio: 0.012, error: 0.02, tex: 1024 },
  // Hillside School (photo pass 2026-12-23): classroom furniture and the small things a school leaves about
  { key: 'school_desk', id: 'SchoolDesk_01', ratio: 0.16, error: 0.01, tex: 512 },
  { key: 'school_chair', id: 'SchoolChair_01', ratio: 0.12, error: 0.01, tex: 512 },
  { key: 'fire_ext', id: 'korean_fire_extinguisher_01', ratio: 0.15, error: 0.006, tex: 256 },
  { key: 'wet_sign', id: 'WetFloorSign_01', ratio: 1, error: 0.001, tex: 256 },
  { key: 'football', id: 'football', ratio: 0.2, error: 0.01, tex: 256 },
  { key: 'ceiling_fan', id: 'ceiling_fan', ratio: 0.12, error: 0.006, tex: 256 },
  { key: 'cardboard_box', id: 'cardboard_box_01', ratio: 0.04, error: 0.01, tex: 256 },
  { key: 'pot_plant', id: 'potted_plant_04', ratio: 0.1, error: 0.01, tex: 256 },
  // Old Town (photo pass 2026-12-23): what a lived-in street and its rooms hold. Pack only ('props-town').
  { key: 'town_cafe', id: 'outdoor_table_chair_set_01', ratio: 0.4, error: 0.004, tex: 512 },
  { key: 'town_plant_a', id: 'potted_plant_01', ratio: 0.07, error: 0.01, tex: 512 },
  { key: 'town_plant_b', id: 'potted_plant_02', ratio: 0.09, error: 0.01, tex: 512 },
  { key: 'town_claypot', id: 'planter_pot_clay', ratio: 0.3, error: 0.004, tex: 256 },
  { key: 'town_aircon', id: 'exterior_aircon_unit', ratio: 0.15, error: 0.004, tex: 512 },
  { key: 'town_bins', id: 'metal_trash_can', ratio: 0.16, error: 0.004, tex: 512 },
  { key: 'town_broom', id: 'wooden_broom', ratio: 0.1, error: 0.006, tex: 256 },
  { key: 'town_bucket', id: 'wooden_bucket_01', ratio: 0.3, error: 0.004, tex: 256 },
  { key: 'town_ladder', id: 'wooden_ladder', ratio: 0.3, error: 0.004, tex: 256 },
  { key: 'town_basket', id: 'wicker_basket_01', ratio: 0.1, error: 0.006, tex: 256 },
  { key: 'town_stool', id: 'wooden_stool_01', ratio: 0.15, error: 0.004, tex: 256 },
  { key: 'town_cabinet', id: 'painted_wooden_cabinet', ratio: 1, error: 0.001, tex: 512 },
  { key: 'town_chair', id: 'painted_wooden_chair_01', ratio: 1, error: 0.001, tex: 256 },
  { key: 'town_bench', id: 'painted_wooden_bench', ratio: 1, error: 0.001, tex: 512 },
  { key: 'town_drawers', id: 'vintage_wooden_drawer_01', ratio: 0.5, error: 0.004, tex: 512 },
  // Scene pass 2026-12-24 (Central's street, Nam Wai, Port, Bridge): things people leave at human scale. Pack only
  // ('props-scene_kit', 'props-scene_street', 'props-scene_works').
  { key: 'sc_handtruck', id: 'hand_truck', ratio: 0.1, error: 0.01, tex: 512 },
  { key: 'sc_crate_b', id: 'plastic_crate_02', ratio: 0.35, error: 0.006, tex: 256 },
  // Round 4 props pass (pack-only group 'f4park'): the stacked chairs by Headland Park's kiosks
  { key: 'f4_chair', id: 'plastic_monobloc_chair_01', ratio: 0.6, error: 0.004, tex: 512 },
  { key: 'sc_utilbox_a', id: 'utility_box_01', ratio: 0.5, error: 0.004, tex: 512 },
  { key: 'sc_utilbox_b', id: 'utility_box_02', ratio: 0.4, error: 0.004, tex: 512 },
  { key: 'sc_propane', id: 'propane_tank', ratio: 0.35, error: 0.004, tex: 256 },
  { key: 'sc_chalkboard', id: 'standing_chalkboard_01', ratio: 1, error: 0.001, tex: 512 },
  { key: 'sc_planter', id: 'planter_box_01', ratio: 0.3, error: 0.006, tex: 512 },
  { key: 'sc_lpg', id: 'small_lpg_tank', ratio: 0.12, error: 0.006, tex: 256 },
  { key: 'sc_wateringcan', id: 'watering_can_metal_01', ratio: 0.12, error: 0.006, tex: 256 },
  { key: 'sc_generator', id: 'portable_generator', ratio: 0.05, error: 0.01, tex: 512 },
  { key: 'sc_toolchest', id: 'metal_tool_chest', ratio: 0.15, error: 0.006, tex: 512 },
  { key: 'sc_ibc', id: 'industrial_pastic_container', ratio: 0.3, error: 0.006, tex: 512 },
  { key: 'sc_jerry', id: 'plastic_jerrycan', ratio: 0.25, error: 0.006, tex: 256 },
  { key: 'sc_woodcrate', id: 'wooden_crate_02', ratio: 0.4, error: 0.004, tex: 512 },
  { key: 'sc_rim', id: 'rusted_wheel_rim_01', ratio: 0.1, error: 0.008, tex: 256 },
  { key: 'sc_welder', id: 'portable_welding_cart', ratio: 0.08, error: 0.006, tex: 512 },
  { key: 'sc_ladder', id: 'ladder_sectioned_01', ratio: 0.08, error: 0.006, tex: 256 },
  { key: 'sc_toolcart', id: 'tool_cart', ratio: 0.08, error: 0.006, tex: 512 },
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'rivals-asset-fetch' } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}
async function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  const res = await fetch(url, { headers: { 'User-Agent': 'rivals-asset-fetch' } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.part', Buffer.from(await res.arrayBuffer()));
  fs.renameSync(dest + '.part', dest);
  return dest;
}
function cli(...args) {
  const r = spawnSync('npx', [...CLI, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`gltf-transform ${args.join(' ')}\n${(r.stderr || r.stdout).slice(-800)}`);
}

// Downloads the 1k glTF with its .bin and textures into CACHE/<id>/ and returns the .gltf path.
async function fetchModel(id) {
  const files = await fetchJson(`${API}/files/${id}`);
  const g = files.gltf?.['1k']?.gltf;
  if (!g) throw new Error(`${id}: no 1k glTF on Poly Haven`);
  const dir = path.join(CACHE, id);
  const main = await download(g.url, path.join(dir, path.basename(new URL(g.url).pathname)));
  for (const [rel, f] of Object.entries(g.include || {})) await download(f.url, path.join(dir, rel));
  return main;
}

async function processProp(p) {
  const src = await fetchModel(p.id);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-prop-'));
  const a = path.join(tmp, 'a.glb'), b = path.join(tmp, 'b.glb');
  cli('copy', src, a);
  cli('weld', a, b);
  if (p.ratio < 1) cli('simplify', b, a, '--ratio', String(p.ratio), '--error', String(p.error)); else fs.copyFileSync(b, a);
  cli('resize', a, b, '--width', String(p.tex), '--height', String(p.tex));
  cli('webp', b, a, '--quality', '80');
  cli('prune', a, b);
  const dest = path.join(outDir, p.key + '.glb');
  fs.copyFileSync(b, dest);
  fs.rmSync(tmp, { recursive: true, force: true });
  const info = await fetchJson(`${API}/info/${p.id}`);
  return { key: p.key, id: p.id, name: info.name, authors: Object.keys(info.authors || {}), bytes: fs.statSync(dest).size };
}

const metaPath = path.join(root, 'tools/props-credits.json');
const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
fs.mkdirSync(outDir, { recursive: true });
for (const p of PROPS.filter((x) => !keys || keys.includes(x.key))) {
  const m = await processProp(p);
  meta[p.key] = m;
  console.log(`${p.key.padEnd(12)} ${p.id.padEnd(24)} ${m.bytes} B`);
}
fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1) + '\n');

// The Poly Haven API carries no licence field; every Poly Haven asset is published CC0 (polyhaven.com/license).
const LICENCE = 'CC0 1.0 (Poly Haven asset licence, https://polyhaven.com/license)';
const rows = PROPS.filter((p) => meta[p.key]).map((p) => meta[p.key])
  .map((m) => `| assets/props/${m.key}.glb | ${m.name} | https://polyhaven.com/a/${m.id} | ${m.authors.join(', ')} | ${LICENCE} |`);
const section = [
  '<!-- props:start (generated by tools/fetch-props.mjs) -->',
  '## 3D props',
  '',
  '| File | Asset | Source | Author(s) | Licence |',
  '|---|---|---|---|---|',
  ...rows,
  '',
  'Processing (tools/fetch-props.mjs, @gltf-transform/cli): 1k glTF welded, simplified with meshoptimizer,',
  'textures resized to 512 px (car 1024 px, trash bag 256 px) and re-encoded as WebP, packed into one .glb per prop.',
  '<!-- props:end -->',
].join('\n');
const creditsPath = path.join(root, 'assets/CREDITS.md');
let credits = fs.readFileSync(creditsPath, 'utf8');
const re = /<!-- props:start[\s\S]*?<!-- props:end -->/;
credits = re.test(credits) ? credits.replace(re, section) : credits.trimEnd() + '\n\n' + section + '\n';
fs.writeFileSync(creditsPath, credits);
