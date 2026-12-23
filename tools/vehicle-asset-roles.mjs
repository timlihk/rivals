// Part roles for tools/vehicle-asset-prep.mjs: which source material / node becomes paint, trim,
// glass (per window), lamp lens, lamp, tyre or number plate; the per-vertex colour and material inputs
// baked from the source textures; the shared UCB texture atlas.
import fs from 'node:fs';
import path from 'node:path';
import { io, sharp } from './vehicle-asset-lib.mjs';
import { decode, sample, srgbToLin, bounds, splitPart, compact } from './vehicle-asset-geo.mjs';

// Atlas: 3 x 2 tiles of TILE px, each source texture shrunk to TILE - 2 * GUT with its edge pixels
// copied into the gutter (no bleeding between tiles down the mip chain).
const TILE = 512, GUT = 8, COLS = 3, ROWS = 2;
export const ATLAS_TILES = ['UCB_Lights_and_Glass', 'UCB_Interiors_2', 'UCB_Interiors_1', 'UCB_BOTTOM', 'UCB_BOTTOM_LT', 'RB1c_Tire_1k'];
const tileOf = (matName) => {
  if (/Lights_and_Glass/.test(matName)) return 0;
  if (/Interiors_2/.test(matName)) return 1;
  if (/Interiors_1|Interior_Trim/.test(matName)) return 2;
  if (/BOTTOM_LT/.test(matName)) return 4;
  if (/BOTTOM/.test(matName)) return 3;
  if (/Tire/.test(matName)) return 5;
  return -1;
};

// Output materials (placeholders: the game swaps in its own vehicle materials, see vehicles.json).
export const MATS = {
  paint: { color: [0.5, 0.04, 0.04, 1], rough: 0.4, metal: 0 },
  trim: { color: [1, 1, 1, 1], rough: 0.7, metal: 0, vcol: true },
  glass: { color: [1, 1, 1, 0.6], rough: 0.05, metal: 0, blend: true, vcol: true },
  tyre: { color: [1, 1, 1, 1], rough: 0.85, metal: 0, vcol: true },
  plate: { color: [0.9, 0.9, 0.86, 1], rough: 0.5, metal: 0.1 },
};
// Lamp kinds (aux.w code) and their night glow (aux.z).
const LAMPS = [[/Headlight/i, 1, 1.0], [/Brake|Taillight/i, 2, 0.8], [/Reverse/i, 3, 0], [/Blinker/i, 4, 0]];

const centroidZ = (p) => { let s = 0; for (let i = 2; i < p.pos.length; i += 3) s += p.pos[i]; return s / (p.pos.length / 3); };

// Role of a source part, or null to drop it (badges: the shared badge sheet carries real makers' logos).
export function classify(p) {
  const m = p.mat?.getName() || '', n = (p.name || '').replace(m, ''); // node names embed the material name
  if (/Carbadges|Badge/i.test(m + n)) return null;
  if (/Numberplate/i.test(m)) return { role: 'plate', plateName: centroidX(p) > 0 ? 'plate_front' : 'plate_rear' };
  if (/bodymat/i.test(m)) return { role: 'paint' };
  if (/Tire/i.test(m)) return { role: 'wheel' };
  if (/Lights_and_Glass_Transperent/i.test(m)) {
    if (/light/i.test(n)) return { role: 'lens' };
    const side = centroidZ(p) < 0 ? 'L' : 'R';
    if (/Windshield/i.test(n)) return { role: 'glass', glassName: 'glass_ws' };
    if (/Rear_?Glass|Glass_?Rear/i.test(n)) return { role: 'glass', glassName: 'glass_rs' };
    if (/Driver|Pass/i.test(n)) return { role: 'glass', glassName: 'glass_door_' + side };
    return { role: 'glass', glassName: 'glass_side' };
  }
  if (/Lights_and_Glass/i.test(m)) return { role: 'lamp' };
  if (/Interior/i.test(m)) return { role: 'interior' };
  if (/BOTTOM/i.test(m)) return { role: /Suspension/i.test(n) ? 'susp' : 'bottom' };
  return { role: 'trim' };
}
function centroidX(p) { let s = 0; for (let i = 0; i < p.pos.length; i += 3) s += p.pos[i]; return s / (p.pos.length / 3); }

// Bakes COLOR_0 (linear) and _AUX from the source textures, then moves the UVs into the atlas tile.
// _AUX: trim / lamps / tyres (roughness, metalness, night glow, lamp kind / 8); glass (crazing 0,
// dust 0, lens 1 or 0, 0) - the same channels the game's trim / glass shaders read from `aux`.
export async function bake(p) {
  const info = classify(p);
  if (!info) return [];
  Object.assign(p, info);
  if (p.role === 'paint') return [{ ...p, uv: null }];
  const m = p.mat, base = await decode(m?.getBaseColorTexture()), mr = await decode(m?.getMetallicRoughnessTexture());
  const f = m ? m.getBaseColorFactor() : [1, 1, 1, 1], rf = m ? m.getRoughnessFactor() : 0.7, mf = m ? m.getMetallicFactor() : 0;
  const n = p.pos.length / 3, col = new Float32Array(n * 4), aux = new Float32Array(n * 4);
  const lamp = p.role === 'lamp' ? (LAMPS.find(([re]) => re.test(p.name)) || [null, 0, 0]) : null;
  for (let i = 0; i < n; i++) {
    const u = p.uv ? p.uv[i * 2] : 0, v = p.uv ? p.uv[i * 2 + 1] : 0;
    const c = base && p.uv ? sample(base, u, v) : [1, 1, 1, 1];
    for (let k = 0; k < 3; k++) col[i * 4 + k] = srgbToLin(c[k]) * f[k];
    col[i * 4 + 3] = c[3] * f[3];
    if (p.role === 'glass' || p.role === 'lens') { aux.set([0, 0, p.role === 'lens' ? 1 : 0, 0], i * 4); continue; }
    const q = mr && p.uv ? sample(mr, u, v, 1) : [0, 1, 0, 1];
    const rough = lamp ? 0.25 : Math.min(1, Math.max(0.05, q[1] * rf)), metal = lamp ? 0 : Math.min(1, q[2] * mf);
    aux.set([rough, metal, lamp ? lamp[2] : 0, lamp ? lamp[1] / 8 : 0], i * 4);
  }
  const t = tileOf(m?.getName() || '');
  let uv = null;
  if (p.uv && t >= 0) {
    uv = new Float32Array(p.uv.length);
    const tx = (t % COLS) * TILE + GUT, ty = Math.floor(t / COLS) * TILE + GUT, span = TILE - 2 * GUT;
    for (let i = 0; i < n; i++) {
      const u = Math.min(1, Math.max(0, p.uv[i * 2])), v = Math.min(1, Math.max(0, p.uv[i * 2 + 1]));
      uv[i * 2] = (tx + u * span) / (COLS * TILE); uv[i * 2 + 1] = (ty + v * span) / (ROWS * TILE);
    }
  }
  const out = { ...p, col, aux, uv };
  if (p.glassName === 'glass_side') return ['L', 'R'].map((s) => splitPart(out, (x, y, z) => (s === 'L' ? z < 0 : z >= 0), out.name)).filter(Boolean)
    .map((q) => ({ ...q, glassName: 'glass_side_' + (centroidZ(q) < 0 ? 'L' : 'R') }));
  return [out];
}

// A wheel (tyre + rim + brake) as a node-local mesh around its centre.
export function wheelOf(p) {
  const b = bounds([p]), c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2), r = (b.max[1] - b.min[1]) / 2;
  let rim = 0;
  for (let i = 0; i < p.pos.length / 3; i++) if (p.aux && p.aux[i * 4 + 1] > 0.5) rim = Math.max(rim, Math.hypot(p.pos[i * 3] - c[0], p.pos[i * 3 + 1] - c[1]));
  const pos = Float32Array.from(p.pos, (v, i) => v - c[i % 3]);
  const name = 'wheel_' + (c[0] > 0 ? 'F' : 'R') + (c[2] < 0 ? 'L' : 'R');
  return { name, center: c.map((x) => +x.toFixed(4)), r: +r.toFixed(3), rim: +(rim || r * 0.62).toFixed(3), part: { ...p, pos } };
}

// The source plate (frame + embossed characters) replaced by one quad over its face, UV 0..1 left to
// right as seen from outside, for the game's own plate decal.
export function plateQuad(p) {
  const b = bounds([p]), front = p.plateName === 'plate_front', x = front ? b.max[0] + 0.002 : b.min[0] - 0.002;
  const [z0, z1, y0, y1] = [b.min[2], b.max[2], b.min[1], b.max[1]];
  const pos = new Float32Array([x, y0, z0, x, y0, z1, x, y1, z1, x, y1, z0]);
  const nx = front ? 1 : -1, nrm = new Float32Array([nx, 0, 0, nx, 0, 0, nx, 0, 0, nx, 0, 0]);
  const uL = (z) => (front ? (z1 - z) : (z - z0)) / (z1 - z0);
  const uv = new Float32Array([uL(z0), 1, uL(z1), 1, uL(z1), 0, uL(z0), 0]);
  const idx = front ? new Uint32Array([0, 2, 1, 0, 3, 2]) : new Uint32Array([0, 1, 2, 0, 2, 3]);
  return compact({ name: p.plateName, mat: p.mat, pos, nrm, uv, idx });
}

// Builds the atlas from the first source model that has each tile's texture.
export async function buildAtlas(srcDir, vehicles, file) {
  const I = await io(), found = new Map();
  for (const v of vehicles) {
    const doc = await I.read(path.join(srcDir, v.uid, 'model.glb'));
    for (const m of doc.getRoot().listMaterials()) {
      const t = tileOf(m.getName()), tex = m.getBaseColorTexture();
      if (t >= 0 && tex && !found.has(t) && ATLAS_TILES[t] === m.getName().replace('_Transperent', '')) found.set(t, tex.getImage());
    }
  }
  const comps = [];
  for (const [t, img] of found) {
    const tile = await sharp(Buffer.from(img)).resize(TILE - 2 * GUT, TILE - 2 * GUT).extend({ top: GUT, bottom: GUT, left: GUT, right: GUT, extendWith: 'copy' }).toBuffer();
    comps.push({ input: tile, left: (t % COLS) * TILE, top: Math.floor(t / COLS) * TILE });
  }
  const missing = ATLAS_TILES.filter((_, t) => !found.has(t));
  if (missing.length) console.log('atlas: missing tiles', missing.join(', '));
  const buf = await sharp({ create: { width: COLS * TILE, height: ROWS * TILE, channels: 3, background: { r: 20, g: 20, b: 20 } } })
    .composite(comps).webp({ quality: 80 }).toBuffer();
  fs.writeFileSync(file, buf);
  return buf.length;
}
