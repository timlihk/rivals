// Façades for the Hong Kong Central map: one world-space procedural material draws every building's
// window grid (no textures, no UVs): curtain-wall glass towers with mullions and spandrels, ribbon-window
// office slabs, punched-window residential blocks (tong lau) and stone civic fronts, with shopfronts on the
// ground floor. Per vertex: colour (wall / glass tint) and hk = (style, seed, floor height, base y).
// At night (the weather's lamp colour) a hashed share of the windows lights up.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { HK_LOOK, STYLE } from './hk_config.js';
import { isConvex, polyArea } from './map_geo.js';

export { STYLE };

const VS_DECL = 'attribute vec4 hk;\nvarying vec4 vHk;';
const FS_DECL = [
  'varying vec4 vHk;',
  'float hkHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }',
  'float hkLine(float x, float w) { float f = fract(x); return step(f, w) + step(1.0 - w, f); }',
].join('\n');

// Mask terms (all in metres, world space): u runs along the wall, y up. glass = 1 on a pane.
const FS_BODY = [
  'vec3 hkN = normalize(cross(dFdx(vWPosAO), dFdy(vWPosAO)));',
  'float hkWall = 1.0 - step(0.7, abs(hkN.y));',
  'float hkU = abs(hkN.x) > abs(hkN.z) ? vWPosAO.z : vWPosAO.x;',
  'float hkY = vWPosAO.y - vHk.w;',
  'float hkUse = floor(vHk.x / 8.0 + 0.001);',
  'float hkFl = max(vHk.z, 2.5), hkFi = floor(hkY / hkFl), hkFy = fract(hkY / hkFl);',
  'float hkSt = vHk.x - hkUse * 8.0 + 0.5;',
  'float hkGlass = 0.0, hkFrame = 0.0, hkCol = 1.6;',
  'if (hkSt < 1.0) {',            // curtain wall: 1.5 m mullions, transom and a dark spandrel band per floor
  '  hkCol = 1.5; float m = hkLine(hkU / hkCol, 0.035); float t = hkLine(hkFy, 0.02);',
  '  hkFrame = max(m, t); hkGlass = 1.0 - hkFrame; hkGlass *= mix(0.55, 1.0, step(0.24, hkFy));',
  '} else if (hkSt < 2.0) {',     // ribbon windows between concrete bands
  '  hkCol = 1.8; float band = step(0.36, hkFy) * step(hkFy, 0.9); float m = hkLine(hkU / hkCol, 0.04);',
  '  hkGlass = band * (1.0 - m); hkFrame = band * m;',
  '} else if (hkSt < 3.0) {',     // punched windows: residential bays with sills
  '  hkCol = 3.1; float cu = fract(hkU / hkCol); float win = step(0.2, cu) * step(cu, 0.78) * step(0.3, hkFy) * step(hkFy, 0.82);',
  '  float bar = win * hkLine((cu - 0.2) / 0.29, 0.06); hkGlass = win * (1.0 - bar); hkFrame = bar + step(0.27, hkFy) * step(hkFy, 0.3) * step(0.17, cu) * step(cu, 0.81);',
  '} else if (hkSt < 4.0) {',     // stone: tall windows in deep reveals
  '  hkCol = 3.6; float cu = fract(hkU / hkCol); hkGlass = step(0.3, cu) * step(cu, 0.7) * step(0.22, hkFy) * step(hkFy, 0.78);',
  '}',
  'float hkShop = step(hkY, 4.6) * step(0.0, hkY) * hkWall * step(hkSt, 3.5) * step(hkUse, 4.5);', // ground-floor shopfronts (not on civic fronts)
  'if (hkShop > 0.5) { float m = hkLine(hkU / 3.0, 0.03); float sill = step(hkY, 0.35) + step(3.6, hkY); hkGlass = (1.0 - m) * (1.0 - sill); hkFrame = max(m, sill * step(hkY, 3.95)); }',
  'hkGlass *= hkWall * step(hkSt, 3.5); hkFrame *= hkWall * step(hkSt, 3.5);',
  'vec3 hkCell = vec3(floor(hkU / hkCol), hkFi, vHk.y);',
  'float hkH = hkHash(hkCell);',
  // curtain wall: the vertex colour is the glass tint; other styles: dark panes that take a little of the wall colour
  'vec3 hkGlassC = hkSt < 1.0 ? vColor.rgb * (0.82 + 0.3 * hkH) : (vec3(0.1, 0.14, 0.18) + vColor.rgb * 0.07) * (1.0 - 0.25 * hkShop);',
  'vec3 hkWallC = hkSt < 1.0 ? vec3(' + HK_LOOK.spandrel.join(', ') + ') : vColor.rgb * (0.9 + 0.12 * hkHash(vec3(hkFi, vHk.y, 3.0)));',
  'if (hkSt < 1.0) hkWallC = mix(hkWallC, vColor.rgb * 0.55, 0.5);',
  'diffuseColor.rgb = mix(hkWallC, hkGlassC, hkGlass);',
  'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(' + HK_LOOK.frame.join(', ') + '), hkFrame * 0.85);',
].join('\n');

const FS_ROUGH = [
  'roughnessFactor = mix(mix(' + HK_LOOK.wallRough + ', ' + HK_LOOK.frameRough + ', hkFrame), ' + HK_LOOK.glassRough + ', hkGlass);',
  'metalnessFactor = mix(mix(0.0, 0.6, hkFrame), ' + HK_LOOK.glassMetal + ', hkGlass);',
].join('\n');

const FS_EMIT = [
  '{ float hkNight = clamp(wxLampCol.g * 0.5, 0.0, 1.0);',
  '  float hkLit = step(' + HK_LOOK.litShare + ', fract(hkH * 7.13)) * hkGlass * hkNight;',
  '  float hkShopLit = hkShop * hkGlass * hkNight * step(0.25, hkH);',
  '  vec3 hkWarm = mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.92, 1.0), step(0.6, fract(hkH * 3.7)));',
  // shopfront light by ground-floor use: food warm amber, bank cool white, shops and hotels warm white
  '  vec3 hkShopC = hkUse > 1.5 && hkUse < 2.5 ? vec3(1.0, 0.76, 0.46) : hkUse > 2.5 && hkUse < 3.5 ? vec3(0.8, 0.9, 1.0) : vec3(1.0, 0.93, 0.82);',
  '  totalEmissiveRadiance += hkWarm * hkLit * ' + HK_LOOK.windowGlow + ' * (0.4 + 0.6 * fract(hkH * 13.1)) + hkShopC * hkShopLit * ' + HK_LOOK.shopGlow + '; }',
].join('\n');

function facadeCompile(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + VS_DECL)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHk = hk;');
  let fs = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + FS_DECL)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + FS_BODY)
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + FS_ROUGH);
  if (fs.includes('wxLampCol')) fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FS_EMIT);
  shader.fragmentShader = fs;
}

const mats = new WeakMap();
// The façade material for a material library M (one per M, so tests with stand-ins stay isolated).
export function facadeMaterial(M) {
  if (!mats.has(M)) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, envMapIntensity: HK_LOOK.envK });
    mats.set(M, withAO(m, 'hk-facade', facadeCompile));
  }
  return mats.get(M);
}

// ---------------------------------------------------------------- geometry
// Collects façade prisms into flat arrays; build() returns one BufferGeometry (position, normal, color, hk).
export class FacadeBatch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.hk = []; this.idx = []; }
  _v(x, y, z, nx, ny, nz, c, s) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(c[0], c[1], c[2]); this.hk.push(s[0], s[1], s[2], s[3]);
    return this.pos.length / 3 - 1;
  }
  // Wall quad from (ax, az) to (bx, bz) between y0 and y1, facing outward (to the right of a -> b).
  wall(ax, az, bx, bz, y0, y1, c, s) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-3) return;
    const nx = (bz - az) / L, nz = -(bx - ax) / L;
    const i = this._v(ax, y0, az, nx, 0, nz, c, s), j = this._v(bx, y0, bz, nx, 0, nz, c, s);
    const k = this._v(bx, y1, bz, nx, 0, nz, c, s), l = this._v(ax, y1, az, nx, 0, nz, c, s);
    this.idx.push(i, k, j, i, l, k);
  }
  // Flat polygon from 3D points (3 or 4, any winding) facing roughly along `out` [x, y, z].
  face(p, c, s, out) {
    const [a, b, d] = p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz);
    if (L < 1e-9) return;
    nx /= L; ny /= L; nz /= L;
    const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0;
    const base = this.pos.length / 3, order = flip ? [...p].reverse() : p;
    for (const q of order) this._v(q[0], q[1], q[2], flip ? -nx : nx, flip ? -ny : ny, flip ? -nz : nz, c, s);
    this.idx.push(base, base + 1, base + 2);
    if (order.length === 4) this.idx.push(base, base + 2, base + 3);
  }
  // Horizontal polygon at y (up = true faces +y). Uses a fan for convex footprints, Earcut only for concave ones.
  cap(pts, y, up, c, s) {
    const n = pts.length;
    if (n < 3) return;
    const base = this.pos.length / 3;
    for (const [x, z] of pts) this._v(x, y, z, 0, up ? 1 : -1, 0, c, s);
    if (isConvex(pts)) {
      const flip = (polyArea(pts) < 0) !== up;
      for (let i = 1; i + 1 < n; i++) {
        if (!flip) this.idx.push(base, base + i, base + i + 1); else this.idx.push(base, base + i + 1, base + i);
      }
      return;
    }
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const [a, b, d] of tris) {
      // y of (B - A) x (D - A) decides which way the triangle faces
      const [ax, az] = pts[a], [bx, bz] = pts[b], [dx, dz] = pts[d];
      const ny = (bz - az) * (dx - ax) - (bx - ax) * (dz - az);
      if ((ny > 0) === up) this.idx.push(base + a, base + b, base + d); else this.idx.push(base + a, base + d, base + b);
    }
  }
  // Horizontal polygon with a height per vertex (skillion roofs).
  capH(pts, ys, up, c, s) {
    const n = pts.length;
    if (n < 3) return;
    const out = [0, up ? 1 : -1, 0];
    if (isConvex(pts)) {
      for (let i = 1; i + 1 < n; i++) this.face([[pts[0][0], ys[0], pts[0][1]], [pts[i][0], ys[i], pts[i][1]], [pts[i + 1][0], ys[i + 1], pts[i + 1][1]]], c, s, out);
      return;
    }
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const [a, b, d] of tris) this.face([[pts[a][0], ys[a], pts[a][1]], [pts[b][0], ys[b], pts[b][1]], [pts[d][0], ys[d], pts[d][1]]], c, s, out);
  }
  // Prism over a footprint (any winding) from y0 to y1, a flat cap in roofC (null: the caller adds the roof
  // with src/hk_roof.js) and a soffit when it floats (y0 > 0).
  prism(pts, y0, y1, c, s, roofC = c) {
    const cw = polyArea(pts) > 0; // clockwise on screen (x right, z down): then wall(a, b) faces outward
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      if (cw) this.wall(a[0], a[1], b[0], b[1], y0, y1, c, s); else this.wall(b[0], b[1], a[0], a[1], y0, y1, c, s);
    }
    const rs = [STYLE.roof, s[1], s[2], s[3]];
    if (roofC) this.cap(pts, y1, true, roofC, rs);
    if (y0 > 0.3) this.cap(pts, y0, false, roofC || c, rs);
  }
  get empty() { return this.idx.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('hk', new THREE.Float32BufferAttribute(this.hk, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((this.pos.length / 3) * 2), 2));
    g.setIndex(this.idx);
    return g;
  }
}
