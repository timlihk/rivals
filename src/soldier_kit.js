// What a man carries besides the vest every soldier wears: a pack, a radio with its antenna, a scarf round the
// neck, knee pads, a butt pack and a dump pouch on the belt. From 15 m and beyond these are what tell one figure
// from the next: the outline of his back, neck and legs. The pieces are extra skinned triangles in the soldier's
// own mesh (still one draw call, one shared material); each vertex carries its piece number in `look.w`, and the
// man's kit bits travel in the high bits of `look.x` (src/soldier_look.js), so the vertex stage folds away the
// pieces he does not carry. Hit volumes are bone boxes of their own (src/soldier_config.js HIT_BOXES): kit adds
// none and changes none. The pieces read a painted patch of the atlas (paintKitPatch below).
import * as THREE from 'three';
import { KIT_GEAR as K } from './soldier_look_config.js';

export const PIECES = ['pack', 'radio', 'scarf', 'knee', 'belt'];
export const PIECE_STEP = 12; // look.w byte of piece n (1-based) is n * PIECE_STEP: below the goggles' 128
export const KIND_BITS = 3; // look.x: the low bits are the enemy kind, the rest the kit bits

function hash(n, salt) {
  let h = Math.imul((n | 0) ^ (salt * 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
}

// The kit bits of a man (bit n: he carries PIECES[n]), from his face number and kind: the same on every page.
export function kitBits(face, kind = 0) {
  if (kind) return K.kinds[kind] ?? 0;
  let bits = 0;
  PIECES.forEach((p, i) => { if (hash(face, 11 + i) < K.share[p]) bits |= 1 << i; });
  return bits;
}

// Sub-rectangles of the kit patch (u0, v0, u1, v1 as shares of the patch).
export const PATCH = {
  packFront: [0.01, 0.01, 0.365, 0.79], packSide: [0.385, 0.01, 0.552, 0.79], scarf: [0.572, 0.012, 0.99, 0.19],
  pad: [0.572, 0.215, 0.74, 0.49], pouch: [0.76, 0.215, 0.93, 0.59], dark: [0.955, 0.25, 0.985, 0.3],
};

const lerp = (a, b, t) => a + (b - a) * t;

class Builder {
  constructor(bones) { this.bones = bones; this.pos = []; this.nor = []; this.uv = []; this.si = []; this.sw = []; this.look = []; this.gear = []; this.idx = []; }

  bone(name) {
    const i = this.bones.findIndex((b) => b.name === name);
    if (i < 0) throw new Error('Soldier kit: no bone ' + name);
    return i;
  }

  // skin: [[bone name, weight], ...] (at most 4); piece: 1-based piece number; gear: hard kit (not dyed cloth)
  add(geo, skin, piece, gear, uvOf) {
    const base = this.pos.length / 3, p = geo.attributes.position, n = geo.attributes.normal, t = geo.attributes.uv;
    const ids = [0, 0, 0, 0], ws = [0, 0, 0, 0];
    skin.forEach(([name, w], i) => { ids[i] = this.bone(name); ws[i] = w; });
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const [u, v] = uvOf(i, t.getX(i), t.getY(i));
      this.uv.push(u, v);
      this.si.push(...ids); this.sw.push(...ws);
      this.look.push(0, 0, 0, piece * PIECE_STEP);
      this.gear.push(gear ? 255 : 0);
    }
    for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
  }
}

const inRect = (r, u, v) => [lerp(r[0], r[2], u), lerp(r[1], r[3], v)];

// A soft-cornered box (a superellipsoid) centred on c: the stuffed shape of a pack, not a crate. front: index of
// the face (BoxGeometry order: +x, -x, +y, -y, +z, -z) that shows the front panel; taper narrows the top (+z).
function softBox(c, size, front, rects, taper = 0, power = 4, seg = 3) {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2], seg, seg, seg), p = g.attributes.position, n = g.attributes.normal;
  const per = (seg + 1) * (seg + 1), h = size.map((s) => s / 2), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const u = [p.getX(i) / h[0], p.getY(i) / h[1], p.getZ(i) / h[2]];
    const len = Math.pow(u.reduce((s, x) => s + Math.pow(Math.abs(x), power), 0), 1 / power);
    const q = u.map((x) => x / len), narrow = 1 - taper * (q[2] * 0.5 + 0.5);
    p.setXYZ(i, c[0] + q[0] * h[0] * narrow, c[1] + q[1] * h[1], c[2] + q[2] * h[2]);
    v.set(Math.sign(q[0]) * Math.pow(Math.abs(q[0]), power - 1) / h[0], Math.sign(q[1]) * Math.pow(Math.abs(q[1]), power - 1) / h[1],
      Math.sign(q[2]) * Math.pow(Math.abs(q[2]), power - 1) / h[2]).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return { geo: g, uvOf: (i, u, w) => inRect(Math.floor(i / per) === front ? rects[0] : rects[1], u, 1 - w) };
}

// Outermost bind-space coordinate of the body's own vertices inside a box: axis 0 x, 1 y; sign +1 max, -1 min.
function surface(P, axis, sign, lo, hi, fallback) {
  let best = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    if (P[i] < lo[0] || P[i] > hi[0] || P[i + 1] < lo[1] || P[i + 1] > hi[1] || P[i + 2] < lo[2] || P[i + 2] > hi[2]) continue;
    best = Math.max(best, sign * P[i + axis]);
  }
  return Number.isFinite(best) ? sign * best : fallback;
}

// The kit pieces as plain arrays, in the soldier's bind space (z up, his back towards +y, his left +x).
// P: the body's bind-space vertex positions (flat), bones: the skeleton's bones; rect(name, u, v) -> atlas UV.
export function kitPieces(P, bones) {
  const B = new Builder(bones), far = 9;
  // pack: on the back between belt and shoulder blades, below the recognition panel
  const G = K.pack, backY = surface(P, 1, 1, [-0.1, 0, G.z - G.size[2] * 0.3], [0.1, far, G.z + G.size[2] * 0.3], 0.2);
  let s = softBox([0, backY + G.size[1] / 2 - G.sink, G.z], G.size, 2, [PATCH.packFront, PATCH.packSide], G.taper);
  B.add(s.geo, [['Bip01_Spine2', 0.55], ['Bip01_Spine1', 0.45]], 1, false, s.uvOf);
  // radio pouch high on the left of the back, and its whip antenna
  const R = K.radio, radioY = surface(P, 1, 1, [R.x - 0.04, 0, R.z - 0.06], [R.x + 0.04, far, R.z + 0.06], 0.16);
  s = softBox([R.x, radioY + R.size[1] / 2 - 0.012, R.z], R.size, 2, [PATCH.pouch, PATCH.pouch]);
  B.add(s.geo, [['Bip01_Spine2', 1]], 2, true, s.uvOf);
  const a0 = new THREE.Vector3(R.x, radioY + R.size[1] / 2, R.z + R.size[2] / 2 - 0.01), a1 = new THREE.Vector3(R.x + R.whip[0], a0.y + R.whip[1], a0.z + R.whip[2]);
  const whip = new THREE.CylinderGeometry(R.whipR * 0.6, R.whipR, a0.distanceTo(a1), 4, 1);
  whip.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), a1.clone().sub(a0).normalize()));
  whip.translate((a0.x + a1.x) / 2, (a0.y + a1.y) / 2, (a0.z + a1.z) / 2);
  B.add(whip, [['Bip01_Spine2', 1]], 2, true, (i, u, v) => inRect(PATCH.dark, u, v));
  // scarf: a bunched ring of cloth round the neck, over the collar
  const S = K.scarf, ring = new THREE.TorusGeometry(S.ring, S.tube, 6, 14);
  ring.scale(S.scale[0], S.scale[1], S.scale[2]);
  ring.translate(S.at[0], S.at[1], S.at[2]);
  ring.computeVertexNormals();
  B.add(ring, [['Bip01_Neck', 0.5], ['Bip01_Spine2', 0.5]], 3, false, (i, u, v) => inRect(PATCH.scarf, u, v));
  // knee pads: strapped just below each knee, they ride the shin
  const N = K.knee;
  for (const [side, name] of [[1, 'Bip01_L_Calf'], [-1, 'Bip01_R_Calf']]) {
    const j = bones.find((b) => b.name === name), kp = j ? jointOf(j) : new THREE.Vector3(side * 0.109, -0.016, 0.497);
    const frontY = surface(P, 1, -1, [kp.x - 0.04, -far, kp.z - 0.05], [kp.x + 0.04, 0.02, kp.z + 0.03], -0.1);
    const pad = new THREE.SphereGeometry(1, 8, 6);
    pad.scale(N.size[0], N.size[1], N.size[2]);
    pad.translate(kp.x, frontY + N.size[1] * 0.35, kp.z - 0.012);
    pad.computeVertexNormals();
    B.add(pad, [[name, 1]], 4, true, (i, u, v) => inRect(PATCH.pad, u, v));
  }
  // belt kit: a butt pack behind and a dump pouch on the left hip
  const T = K.belt, buttY = surface(P, 1, 1, [-0.08, 0, T.z - 0.05], [0.08, far, T.z + 0.05], 0.12);
  s = softBox([0, buttY + T.size[1] / 2 - 0.02, T.z], T.size, 2, [PATCH.pouch, PATCH.packSide]);
  B.add(s.geo, [['Bip01_Pelvis', 1]], 5, false, s.uvOf);
  const D = K.dump, hipX = surface(P, 0, 1, [0.05, -0.06, D.z - 0.07], [0.3, 0.08, D.z + 0.07], 0.2);
  s = softBox([hipX + D.size[0] / 2 - 0.015, 0.02, D.z], D.size, 0, [PATCH.pouch, PATCH.packSide]);
  B.add(s.geo, [['Bip01_L_Thigh', 1]], 5, false, s.uvOf);
  return B;
}

let bindOf = null; // set by kitGeometry: bone -> bind-space joint position
function jointOf(bone) { return bindOf(bone); }

// The pieces as a geometry with the merged soldier's attribute set. like: a geometry of the body (attribute types),
// P: the body's vertex positions in the mesh's own space, skeleton: the body's skeleton; uvOf(u, v, out): atlas UV
// of a point of the kit patch.
export function kitGeometry(like, P, skeleton, uvOf) {
  bindOf = (bone) => new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[skeleton.bones.indexOf(bone)].clone().invert());
  const B = kitPieces(P, skeleton.bones), n = B.pos.length / 3, g = new THREE.BufferGeometry(), uv = new THREE.Vector2();
  bindOf = null;
  const uvs = new Float32Array(n * 2), kit = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    uvOf(B.uv[i * 2], B.uv[i * 2 + 1], uv).toArray(uvs, i * 2);
    kit[i * 4] = B.gear[i];
    kit[i * 4 + 3] = Math.round(THREE.MathUtils.clamp(B.pos[i * 3 + 2] / 2, 0, 1) * 255);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const si0 = like.attributes.skinIndex, sw0 = like.attributes.skinWeight;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new si0.array.constructor(B.si), 4, si0.normalized));
  const W = sw0.array.constructor, wk = sw0.normalized ? (W === Uint8Array ? 255 : 65535) : 1;
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new W(B.sw.map((x) => x * wk)), 4, sw0.normalized));
  g.setAttribute('look', new THREE.Uint8BufferAttribute(new Uint8Array(B.look), 4, true));
  g.setAttribute('kit', new THREE.Uint8BufferAttribute(kit, 4, true));
  g.setAttribute('team', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
  g.setAttribute('part', new THREE.Uint8BufferAttribute(new Uint8Array(n * 4), 4, true));
  for (const name of Object.keys(g.attributes)) if (like.attributes[name]) g.attributes[name].gpuType = like.attributes[name].gpuType;
  g.setIndex(B.idx);
  return g;
}

// Smooth deterministic value noise for the painted patch.
function lattice(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy), b = lattice(ix + 1, iy), c = lattice(ix, iy + 1), d = lattice(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// Colour (sRGB 0..1) and roughness of one point of the kit patch (u, v: shares of the patch). Pure, so the
// patch can be checked in Node. Worn nylon packs with webbing rows, straps and a zipper; a checked scarf;
// a moulded knee pad; a flapped pouch.
export function kitTexel(u, v) {
  const C = K.colours, inside = (r) => u >= r[0] - 0.012 && u <= r[2] + 0.012 && v >= r[1] - 0.012 && v <= r[3] + 0.012;
  const local = (r) => [(u - r[0]) / (r[2] - r[0]), (v - r[1]) / (r[3] - r[1])];
  const grain = vnoise(u * 260, v * 170) * 0.5 + vnoise(u * 90, v * 60) * 0.5;
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  if (inside(PATCH.scarf)) {
    const [x, y] = local(PATCH.scarf), cx = Math.abs(((x * 14) % 1) - 0.5), cy = Math.abs(((y * 4) % 1) - 0.5);
    const check = (cx < 0.16 ? 1 : 0) + (cy < 0.16 ? 1 : 0), fold = 0.78 + 0.3 * vnoise(x * 9, y * 2.5);
    return { rgb: mul(check ? C.scarfDark : C.scarf, fold * (0.9 + 0.2 * grain) * (check === 2 ? 0.8 : 1)), rough: 0.95 };
  }
  if (inside(PATCH.pad)) {
    const [x, y] = local(PATCH.pad), ridge = Math.abs(y - 0.5) < 0.06 || Math.abs(x - 0.5) < 0.05 ? 1.5 : 1;
    return { rgb: mul(C.pad, ridge * (0.8 + 0.4 * grain)), rough: 0.5 };
  }
  if (inside(PATCH.dark)) return { rgb: C.whip, rough: 0.45 };
  const pouch = inside(PATCH.pouch), side = inside(PATCH.packSide);
  if (pouch || side || inside(PATCH.packFront)) {
    const [x, y] = local(pouch ? PATCH.pouch : side ? PATCH.packSide : PATCH.packFront);
    let k = 0.82 + 0.36 * grain;
    k *= 0.86 + 0.28 * vnoise(x * 3.1 + 7, y * 4.3); // sun-faded and soiled in patches
    k *= 1 - 0.3 * Math.max(0, y - 0.72) / 0.28; // dirt where it is set down
    const edge = Math.min(x, 1 - x, y, 1 - y);
    k *= 1 + 0.18 * Math.max(0, 1 - edge / 0.05) * vnoise(x * 40, y * 40); // rubbed seams
    let rgb = mul(pouch ? C.pouch : C.pack, k), rough = 0.92;
    if (pouch) {
      if (Math.abs(y - 0.36) < 0.012) rgb = mul(rgb, 0.45); // the flap's edge
      if (Math.abs(x - 0.5) < 0.07 && y > 0.3 && y < 0.5) { rgb = mul(C.strap, 0.9 + 0.3 * grain); rough = 0.6; } // tab
    } else if (side) {
      if (Math.abs(y - 0.42) < 0.035) { rgb = mul(C.strap, 0.8 + 0.4 * grain); rough = 0.7; }
      if (Math.abs(y - 0.42) < 0.05 && Math.abs(x - 0.5) < 0.12) { rgb = mul(C.buckle, 1); rough = 0.4; }
    } else {
      // webbing rows across the lower panel, stitched every few centimetres
      for (const row of [0.5, 0.63, 0.76]) {
        if (Math.abs(y - row) < 0.022) { rgb = mul(C.strap, (0.85 + 0.3 * grain) * (((x * 9) % 1) < 0.1 ? 0.55 : 1)); rough = 0.75; }
      }
      // two compression straps with buckles, and the lid's zipper
      for (const sx of [0.24, 0.76]) {
        if (Math.abs(x - sx) < 0.035 && y > 0.06 && y < 0.46) { rgb = mul(C.strap, 0.8 + 0.4 * grain); rough = 0.7; }
        if (Math.abs(x - sx) < 0.055 && Math.abs(y - 0.3) < 0.028) { rgb = mul(C.buckle, 1); rough = 0.4; }
      }
      const zip = 0.2 + 0.07 * Math.cos((x - 0.5) * Math.PI);
      if (Math.abs(y - zip) < 0.008 && x > 0.08 && x < 0.92) { rgb = mul(C.buckle, 0.8); rough = 0.45; }
    }
    return { rgb, rough };
  }
  return { rgb: C.pack, rough: 0.92 };
}

// Paints the patch into the colour and roughness atlases. rect: the patch in full-size atlas pixels; k: atlas
// scale; div: the roughness atlas's divisor.
export function paintKitPatch(cc, rc, rect, k, div) {
  const paint = (ctx, s, pick) => {
    const x = Math.round(rect[0] * s), y = Math.round(rect[1] * s), w = Math.max(1, Math.round(rect[2] * s)), h = Math.max(1, Math.round(rect[3] * s));
    const img = ctx.getImageData(x, y, w, h), o = img.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c = pick(kitTexel((i + 0.5) / w, (j + 0.5) / h)), p = (j * w + i) * 4;
      o[p] = c[0]; o[p + 1] = c[1]; o[p + 2] = c[2]; o[p + 3] = 255;
    }
    ctx.putImageData(img, x, y);
  };
  const b = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
  paint(cc, k, (t) => t.rgb.map(b));
  paint(rc, k / div, (t) => { const g = b(t.rough); return [g, g, g]; });
}
