// What the small (soldier / loadout picture) copy of a real weapon model gets from the game: the scope and the
// box magazine that the first-person view builds on a bare rail and an empty well (config_service.js
// SERVICE_FRAMING.scope, REAL_MAG). A few hundred triangles, coloured on the vertices like the copy itself, so
// they merge into its one draw. Pack page only (imported by weapon_service_pack.js).
import * as THREE from 'three';
import { SERVICE_FRAMING, REAL_MAG } from './config_service.js';

const BLACK = [0.016, 0.017, 0.019], STEEL = [0.03, 0.031, 0.033], GLASS = [0.03, 0.05, 0.085];

function paint(geo, rgb) {
  const n = geo.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set(rgb, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute('uv');
  return geo;
}
// A solid of revolution about the bore direction: profile [[radius, z], ...] at height y.
function turned(profile, y, rgb, seg = 10) {
  const geo = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, -z)), seg);
  return paint(geo.rotateX(-Math.PI / 2).translate(0, y, 0), rgb);
}
const block = (w, h, d, x, y, z, rgb) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), rgb);

function scope(p) {
  const { axis: y, front: f, rear: r, rings, rail } = p, mid = (rings[0] + rings[1]) / 2;
  const out = [turned([[0, f + 0.012], [0.026, f + 0.012], [0.031, f], [0.0325, f + 0.002], [0.0325, f + 0.06], [0.017, f + 0.13],
    [0.017, r - 0.095], [0.0205, r - 0.08], [0.0205, r - 0.016], [0.0222, r - 0.01], [0.0215, r], [0.018, r - 0.006], [0, r - 0.005]], y, BLACK, 12)];
  out.push(turned([[0, f + 0.0118], [0.0258, f + 0.0118]], y, GLASS, 12), turned([[0.0184, r - 0.0062], [0, r - 0.0052]], y, GLASS, 12));
  out.push(block(0.041, 0.037, 0.056, 0, y + 0.002, mid, BLACK), block(0.026, 0.014, 0.026, 0, y + 0.027, mid, BLACK), block(0.03, 0.026, 0.026, 0.026, y, mid, BLACK));
  for (const z of rings) out.push(block(0.044, 0.04, 0.017, 0, y, z, BLACK), block(0.026, y - rail - 0.012, 0.022, 0, (y + rail) / 2 - 0.006, z, BLACK));
  return out;
}

function magazine(m) {
  const lean = Math.tan(m.rake) * m.h / 2;
  return [block(m.w, m.h + 0.01, m.d, m.at[0], m.at[1] - m.h / 2 + 0.003, m.at[2] - lean, STEEL)];
}

// Geometries (position, normal, color; indexed) to merge into the small copy of asset id; [] for most.
export function worldExtras(id) {
  const out = [];
  if (SERVICE_FRAMING.scope[id]) out.push(...scope(SERVICE_FRAMING.scope[id]));
  if (REAL_MAG[id]) out.push(...magazine(REAL_MAG[id]));
  return out;
}
