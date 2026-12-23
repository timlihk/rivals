// Street furniture of the Hong Kong Central map: galvanised pedestrian guardrail, water-filled road
// barriers, site hoardings, street lamps (the lamp head uses the shared lamp material so the night
// presets light pools under it), bollards, bins and planters. Every helper adds its own colliders.
import * as THREE from 'three';
import { boxGeo, cylGeo, place, rodGeo } from './geo.js';
import { slab } from './prefabs_large.js';
import { hkTint as tint } from './hk_geo.js';
import { lightProp, registryOf } from './destruct_registry.js';

export function propMaterials(M) {
  const sheet = M.hkCentral === true && typeof M.hoardPaint === 'function' ? M.hoardPaint : M.paint; // Central's worn ply; plain paint elsewhere
  return {
    rich: M.hkCentral === true, // Central's closer fittings; other maps keep the plain props
    galv: M.paint(0.62, 0.65, 0.66), dark: M.paint(0.16, 0.17, 0.18), pole: M.paint(0.42, 0.45, 0.46),
    red: M.paint(0.78, 0.16, 0.12), white: M.paint(0.88, 0.88, 0.86), hoard: sheet(0.36, 0.5, 0.42), hoardBlue: sheet(0.32, 0.42, 0.55),
    yellow: M.paint(0.92, 0.72, 0.1), green: M.paint(0.12, 0.32, 0.2), conc: tint(M.wall, 0.8, 0.8, 0.78), lamp: M.lampOff,
  };
}

// Replicate one picket into a single indexed buffer. Constructing a BufferGeometry for
// every bar dominated allocation in the long boundary railings.
function pickets(axis, at, start, length, height, intervals, y0 = 0) {
  const template = boxGeo(0.018, height - 0.5, 0.018);
  const count = intervals - 1, vertices = template.attributes.position.count;
  const packed = new THREE.BufferGeometry();
  for (const [key, attr] of Object.entries(template.attributes)) {
    const data = new Float32Array(count * attr.array.length);
    for (let i = 0; i < count; i++) data.set(attr.array, i * attr.array.length);
    packed.setAttribute(key, new THREE.BufferAttribute(data, attr.itemSize));
  }
  const pos = packed.attributes.position, indices = [];
  for (let i = 0; i < count; i++) {
    const centre = start + length * (i + 1) / intervals, first = i * vertices;
    const x = axis === 'x' ? centre : at, z = axis === 'z' ? centre : at;
    for (let j = first; j < first + vertices; j++) {
      pos.setXYZ(j, pos.getX(j) + x, pos.getY(j) + y0 + height / 2, pos.getZ(j) + z);
    }
    for (const index of template.index.array) indices.push(first + index);
  }
  packed.setIndex(indices);
  template.dispose();
  return packed;
}

// HK guardrail along x or z from a0 to a1 at `at`: posts every 2.5 m, top and bottom rails, vertical bars.
// Bullets pass (it is mostly air); players cannot.
export function guardrail(b, R, axis, at, a0, a1, o = {}) {
  const h = o.h || 1.1, y0 = o.y || 0, len = a1 - a0;
  if (len < 0.3) return;
  const n = Math.max(1, Math.round(len / 2.5)), mid = (a0 + a1) / 2;
  const bx = (a, y, la, hh, th) => (axis === 'x' ? b.box(R.galv, a, y0 + y, at, la, hh, th, { collide: false }) : b.box(R.galv, at, y0 + y, a, th, hh, la, { collide: false }));
  bx(mid, h - 0.03, len, 0.06, 0.06);
  bx(mid, 0.25, len, 0.05, 0.04);
  bx(mid, h - 0.25, len, 0.04, 0.04);
  for (let i = 0; i <= n; i++) bx(a0 + len * i / n, h / 2, 0.07, h, 0.07);
  const bars = Math.round(len / 0.13);
  if (bars > 1) b.add(R.galv, pickets(axis, at, a0, len, h, bars, y0));
  if (axis === 'x') b.collider(a0, y0, at - 0.06, a1, y0 + h, at + 0.06, { bulletPass: true, surface: 'metal' });
  else b.collider(at - 0.06, y0, a0, at + 0.06, y0 + h, a1, { bulletPass: true, surface: 'metal' });
}

// Row of red / white water-filled barriers (1.0 m long, 0.8 m high) with a mesh panel on top.
export function waterBarriers(b, R, axis, at, a0, a1, o = {}) {
  const n = Math.max(1, Math.floor((a1 - a0) / 1.02));
  for (let i = 0; i < n; i++) {
    const a = a0 + 0.51 + i * 1.02, mat = i % 2 ? R.white : R.red;
    if (axis === 'x') { b.box(mat, a, 0.4, at, 1.0, 0.8, 0.45, { collide: false, c: 0.08 }); b.box(mat, a, 0.06, at, 1.0, 0.12, 0.6, { collide: false }); }
    else { b.box(mat, at, 0.4, a, 0.45, 0.8, 1.0, { collide: false, c: 0.08 }); b.box(mat, at, 0.06, a, 0.6, 0.12, 1.0, { collide: false }); }
  }
  if (o.mesh !== false) {
    const L = n * 1.02;
    if (axis === 'x') { b.box(R.yellow, a0 + L / 2, 1.85, at, L, 0.05, 0.05, { collide: false }); for (let i = 0; i <= n; i += 2) b.box(R.yellow, a0 + i * 1.02, 1.32, at, 0.05, 1.1, 0.05, { collide: false }); }
    else { b.box(R.yellow, at, 1.85, a0 + L / 2, 0.05, 0.05, L, { collide: false }); for (let i = 0; i <= n; i += 2) b.box(R.yellow, at, 1.32, a0 + i * 1.02, 0.05, 1.1, 0.05, { collide: false }); }
  }
  if (axis === 'x') b.collider(a0, 0, at - 0.3, a0 + n * 1.02, 0.8, at + 0.3, { surface: 'rubber' });
  else b.collider(at - 0.3, 0, a0, at + 0.3, 0.8, a0 + n * 1.02, { surface: 'rubber' });
}

// Site hoarding: 2.6 m painted panels with a darker plinth and capping; solid.
export function hoarding(b, R, axis, at, a0, a1, o = {}) {
  const h = o.h || 2.6, t = 0.12, mat = o.blue ? R.hoardBlue : R.hoard;
  if (axis === 'x') slab(b, mat, a0, 0, at - t / 2, a1, h, at + t / 2, { surface: 'wood' });
  else slab(b, mat, at - t / 2, 0, a0, at + t / 2, h, a1, { surface: 'wood' });
  const n = Math.max(1, Math.round((a1 - a0) / 2.4));
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n;
    if (axis === 'x') b.box(R.dark, a, h / 2, at, 0.08, h, t + 0.06, { collide: false }); else b.box(R.dark, at, h / 2, a, t + 0.06, h, 0.08, { collide: false });
  }
  if (axis === 'x') b.box(R.white, (a0 + a1) / 2, h + 0.03, at, a1 - a0, 0.06, t + 0.08, { collide: false });
  else b.box(R.white, at, h + 0.03, (a0 + a1) / 2, t + 0.08, 0.06, a1 - a0, { collide: false });
}

// Street lamp: tapered grey pole with an outreach arm towards (dx, dz); head in the lamp material.
export function streetLamp(b, R, x, z, dx, dz, h = 8.5, y0 = 0) {
  b.add(R.pole, place(cylGeo(0.07, 0.12, h, 10), x, y0 + h / 2, z));
  const arm = 1.6;
  b.add(R.pole, place(boxGeo(arm, 0.08, 0.08), x + dx * arm / 2, y0 + h - 0.1, z + dz * arm / 2, Math.atan2(-dz, dx)));
  const ry = Math.atan2(-dz, dx), at = (g, k, y) => b.add(g[0], place(g[1], x + dx * k, y0 + y, z + dz * k, ry));
  const reg = registryOf(b), lens = (fn) => (reg ? reg.decor('lampFit', reg.capture(fn)) : fn());
  if (!R.rich) { at([R.dark, boxGeo(0.7, 0.14, 0.3, 0.03)], arm, h - 0.2); lens(() => at([R.lamp, boxGeo(0.56, 0.04, 0.22)], arm, h - 0.29)); } else {
    at([R.dark, boxGeo(0.78, 0.07, 0.3, 0.03)], arm + 0.02, h - 0.14);                  // head: canopy, tapered body, gear end, lit lens
    at([R.dark, boxGeo(0.62, 0.09, 0.24, 0.04)], arm + 0.05, h - 0.21);
    at([R.dark, boxGeo(0.2, 0.13, 0.2, 0.03)], arm - 0.36, h - 0.17);
    lens(() => at([R.lamp, boxGeo(0.5, 0.03, 0.18, 0.012)], arm + 0.07, h - 0.265));
    at([R.pole, rodGeo(0.25, 0, 0, 0.95, 0.42, 0, 0.022, 6)], 0, h - 0.55);            // stay under the arm
    b.add(R.pole, place(cylGeo(0.13, 0.15, 0.5, 10), x, y0 + 0.25, z));                // base casing with a door
    b.add(R.dark, place(boxGeo(0.01, 0.3, 0.14), x + 0.145, y0 + 0.26, z));
    b.add(R.pole, place(cylGeo(0.1, 0.1, 0.05, 10), x, y0 + h * 0.42, z));             // joint collar
  }
  b.collider(x - 0.12, y0, z - 0.12, x + 0.12, y0 + h, z + 0.12, { surface: 'metal' });
}

export function bollard(b, R, x, z) {
  b.add(R.dark, place(cylGeo(0.09, 0.1, 0.9, 10), x, 0.45, z));
  b.add(R.white, place(cylGeo(0.095, 0.095, 0.06, 10), x, 0.78, z));
  if (R.rich) { b.add(R.dark, place(cylGeo(0.07, 0.1, 0.05, 10), x, 0.925, z)); b.add(R.dark, place(cylGeo(0.14, 0.15, 0.03, 10), x, 0.015, z)); }
  b.collider(x - 0.1, 0, z - 0.1, x + 0.1, 0.9, z + 0.1, { surface: 'metal' });
}

export const litterBin = lightProp('bin', function litterBin(b, R, x, z) { // can be shot apart (src/destruct.js)
  b.add(R.green, place(cylGeo(0.26, 0.24, 0.95, 12), x, 0.475, z));
  b.add(R.dark, place(cylGeo(0.28, 0.28, 0.06, 12), x, 0.98, z));
  if (R.rich) {
    b.add(R.dark, place(cylGeo(0.3, 0.2, 0.14, 12), x, 1.08, z));                        // hood with an ash tray, bands, feet
    b.add(R.pole, place(cylGeo(0.09, 0.09, 0.02, 10), x, 1.16, z));
    for (const y of [0.28, 0.72]) b.add(R.dark, place(cylGeo(0.265, 0.265, 0.03, 12), x, y, z));
    b.add(R.white, place(boxGeo(0.2, 0.16, 0.01), x, 0.5, z + 0.262));
  }
  b.collider(x - 0.27, 0, z - 0.27, x + 0.27, 1.0, z + 0.27, { surface: 'metal' });
});
