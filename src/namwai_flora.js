// Vegetation of the Nam Wai look: trees with real limbs and crowns of leaf cards, bamboo, shrubs and
// grass. Leaf cards carry a generated cut-out texture (so the sun's shadow map draws dappled shade for
// free), crown-centred normals for volume, a back-lit transmission term and wind sway from the shared
// wind uniform. Everything is collected into one geometry per material. No colliders are made here.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { WIND_U } from './weather_wind.js';
import { airU, scattering } from './pier_air.js';
import { NW_U, nwMat } from './namwai_mats.js';
import { rng } from './namwai_geo.js';
import { nwOn } from './namwai_fx.js';
import { norm, ball } from './flora_math.js';
import { SPRAY, sprayCard, trackLeaf, leafUniforms, LEAF_DECL, LEAF_ALPHA, LEAF_NORMAL } from './flora_scan.js';
import { paintBigLeaves, bigLeafPlants } from './namwai_bigleaf.js';

// ------------------------------------------------------------------ generated leaf textures
const LEAF = {
  broad: { n: 150, len: [5, 8], wid: [2.3, 3.6], rgb: [40, 70, 28], spread: 0.48 },
  shrub: { n: 190, len: [4, 6], wid: [2, 3], rgb: [48, 80, 32], spread: 0.49 },
  bamboo: { n: 40, len: [20, 30], wid: [2.1, 3.0], rgb: [70, 98, 40], spread: 0.44, droop: true },
  grass: { rgb: [60, 80, 34] },
  banana: { rgb: [50, 88, 30] },
};
const LEAF_NW = {
  broad: { ...LEAF.broad, rgb: [24, 52, 20] },
  shrub: { ...LEAF.shrub, rgb: [28, 58, 22] },
  bamboo: { ...LEAF.bamboo, rgb: [54, 80, 32] },
  grass: { rgb: [38, 58, 22] },
  banana: { rgb: [42, 74, 24] },
};
const FINE = { count: 2.4, size: 0.64 }; // the fine set: leaves per card and their size against the plain set
// hi: Nam Wai's own sharper set (four times the grass resolution, twice the leaves'); the other map that uses
// these plants keeps the textures it was tuned with. fine (Hillside School): that map's own colours at twice the
// resolution with more, smaller leaves, so a crown card seen from a few metres is leaves and not blocks of texels.
function leafTexture(kind, hi, fine) {
  const leafy = kind !== 'grass' && kind !== 'banana', F = fine && !hi && leafy;
  const S = F ? 2 : !hi ? 1 : kind === 'grass' ? 4 : 2, N = (kind === 'grass' || kind === 'banana' ? 256 : 128) * S, K = hi ? LEAF_NW[kind] : LEAF[kind], d = new Uint8Array(N * N * 4), rnd = rng(kind.length * 131 + 7);
  for (let i = 0; i < N * N; i++) { d[i * 4] = K.rgb[0]; d[i * 4 + 1] = K.rgb[1]; d[i * 4 + 2] = K.rgb[2]; }
  const put = (x, y, t, a = 255) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const q = (y * N + x) * 4;
    d[q] = K.rgb[0] * t[0]; d[q + 1] = K.rgb[1] * t[1]; d[q + 2] = K.rgb[2] * t[2]; d[q + 3] = a;
  };
  if (kind === 'banana') paintBigLeaves(N, put, rnd);
  else if (kind === 'grass') {
    // Four sorts side by side, a quarter of the width each (a card shows one): fine lawn blades, a
    // broad arching tuft, dry stalks with seed heads over a low base, and a leafy weed with pale flowers.
    const Q = N / 4, DRY = hi ? [1.35, 1.05, 0.95] : [1.9, 1.3, 2.0];
    const blade = (c, x0, h, lean, w, tint, head) => {
      for (let v = 0; v <= h; v += 0.5) {
        const t = v / h, cx = x0 + lean * S * t * t, ww = S * (head && t > 0.84 ? 1.1 * Math.sin((t - 0.84) * 19.6) + 0.6 : w * (1 - t * 0.9)), sh = 0.5 + 0.8 * t;
        for (let x = Math.ceil(cx - ww); x <= cx + ww; x++) if (x > 1 && x < Q - 1) put(c * Q + x, Math.round(v), tint.map((e) => e * sh));
      }
    };
    for (let k = 0; k < 30; k++) { const g = 0.6 + rnd() * 0.6; blade(0, 4 * S + rnd() * (Q - 8 * S), N * (0.35 + rnd() * 0.6), (rnd() - 0.5) * 16, 0.7 + rnd(), rnd() < 0.15 ? DRY : [g, g, g * 0.9]); }
    for (let k = 0; k < 13; k++) { const g = 0.55 + rnd() * 0.6; blade(1, Q / 2 + (rnd() - 0.5) * 12 * S, N * (0.5 + rnd() * 0.48), (rnd() - 0.5) * 44, 1.7 + rnd() * 1.5, [g, g * 1.05, g * 0.8]); }
    for (let k = 0; k < 16; k++) { const g = 0.6 + rnd() * 0.4, st = k < 7; blade(2, 5 * S + rnd() * (Q - 10 * S), N * (st ? 0.7 + rnd() * 0.28 : 0.2 + rnd() * 0.25), (rnd() - 0.5) * (st ? 9 : 20), st ? 0.6 : 1.3, st ? DRY.map((e) => e * (0.8 + 0.3 * g)) : [g, g, g * 0.9], st); }
    for (let k = 0; k < 14; k++) {
      const st = k < 4, g = 0.6 + rnd() * 0.5, x0 = 6 * S + rnd() * (Q - 12 * S);
      if (st) { const h = N * (0.5 + rnd() * 0.4); blade(3, x0, h, (rnd() - 0.5) * 8, 0.6, [g * 0.9, g, g * 0.7]); for (let j = 0; j < 9 * S * S; j++) put(3 * Q + Math.round(x0 + (j % (3 * S)) - 1.5 * S + 0.5), Math.round(h - 3 * S + j / (3 * S)), [3.6, 2.5, Math.floor(j / (3 * S)) === Math.floor(1.5 * S) && j % (3 * S) === Math.floor(1.5 * S) ? 1.5 : 5.5]); }
      else for (let j = 0; j < 2; j++) blade(3, x0 + (j * 2 - 1) * S, N * (0.16 + rnd() * 0.24), (rnd() - 0.5) * 30, 3.4, [g * 0.8, g * 1.1, g * 0.75]);
    }
  } else {
    for (let k = 0, n = K.n * (F ? FINE.count : 1), ls = F ? FINE.size : 1; k < n; k++) {
      const a0 = rnd() * 6.283, rr = Math.sqrt(rnd()) * K.spread * N, cx = N / 2 + Math.cos(a0) * rr, cy = N / 2 + Math.sin(a0) * rr;
      const ang = K.droop ? -1.57 + (rnd() - 0.5) * 1.5 : rnd() * 6.283, len = S * ls * (K.len[0] + rnd() * (K.len[1] - K.len[0])), wid = S * ls * (K.wid[0] + rnd() * (K.wid[1] - K.wid[0]));
      const c = Math.cos(ang), s = Math.sin(ang), tone = 0.55 + rnd() * 0.8, warm = rnd() < 0.12 ? 1.35 : 1;
      for (let y = Math.floor(cy - len); y <= cy + len; y++) for (let x = Math.floor(cx - len); x <= cx + len; x++) {
        const u = ((x - cx) * c + (y - cy) * s) / len, v = (-(x - cx) * s + (y - cy) * c) / wid;
        if (Math.abs(u) >= 1) continue;
        const w = (1 - u * u) ** 0.8;
        if (Math.abs(v) >= w) continue;
        const rib = Math.abs(v) < 0.14 ? 1.22 : 1, sh = tone * rib * (0.78 + 0.3 * (u * 0.5 + 0.5));
        put(x, y, [sh * warm, sh, sh * 0.9]);
      }
    }
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const GRASS_WIDE = 1.5; // widest a grass card is against its height before it is split
const mats = {};
function leafMat(kind, hi, fine) {
  const key = kind + (hi ? '+' : fine && kind !== 'grass' ? 'f' : '');
  if (mats[key]) return mats[key];
  const grass = kind === 'grass';
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(kind, hi, fine), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true, roughness: grass ? 1 : 0.82, metalness: 0 });
  const lu = leafUniforms();
  withAO(m, 'nw-leaf', (s) => {
    Object.assign(s.uniforms, NW_U, airU, lu);
    s.uniforms.wxWind = WIND_U.wxWind;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 wxWind; attribute float aWind; varying float nwTip;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
nwTip=aWind;
{float wp=dot(position.xz,vec2(.31,.47)),ws=aWind*wxWind.z;
transformed.xz+=wxWind.xy*ws*(.20+.16*sin(wxWind.w*1.6+wp));
transformed+=normal*ws*.05*sin(wxWind.w*5.3+wp*7.+position.y*3.);}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 nwSun; uniform float nwV; varying float nwTip;\n' + LEAF_DECL)
      .replace('#include <alphatest_fragment>', LEAF_ALPHA + '\n#include <alphatest_fragment>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal=normalize(vNormal);
${LEAF_NORMAL}
{vec3 sv=normalize((viewMatrix*vec4(nwSun,0.)).xyz);
// grass (the only fully rough leaf): dark at the root, blades turning to face the low sun towards the tip
if(roughness>.9){diffuseColor.rgb*=.3+.28*nwV+(.7-.28*nwV)*nwTip; normal=normalize(normal+sv*nwTip*nwTip*1.3);}
float nl=dot(normal,sv); nwGloss=nl<0.?.2:smoothstep(.0,.35,dot(normal,normalize(vViewPosition)));
float tr=smoothstep(.15,-.5,nl)*pow(max(dot(normalize(vViewPosition),-sv),0.),3.);
// a leaf lit from behind: the light comes through it, yellower (the light loop still gives it the sun's shadow)
if(nl<0.){normal=normalize(normal-2.*nl*sv); diffuseColor.rgb*=mix(vec3(1.),mix(vec3(1.,1.1,.55),vec3(.94,1.06,.58),nwV),nwThrough);}
#if NUM_DIR_LIGHTS>0
totalEmissiveRadiance+=diffuseColor.rgb*mix(vec3(.62,.66,.26),vec3(.56,.66,.26),nwV)*tr*nwThrough*.4*directionalLights[0].color;
#endif
}`)
      // the lit-through side was turned round to face the sun, so the camera sees it edge-on: no sheen there
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor*=nwGloss; material.specularF90*=nwGloss;')
      .replace('#include <packing>', '#include <packing>\n' + scattering)
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb+=saltAir(normalize(vWPosAO-cameraPosition),length(vViewPosition));');
  });
  m.name = 'Nam Wai leaf ' + kind;
  if (grass || !nwOn('leafshadow')) m.userData.noShadow = true;
  m.userData.noAOMesh = true;
  if (kind === 'broad' || kind === 'shrub' || grass) trackLeaf(m, hi ? 'village' : 'fine', kind, lu);
  mats[key] = m;
  return m;
}

// ------------------------------------------------------------------ geometry collectors
class Cards {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.wind = []; this.idx = []; }
  // quad a-b-c-d (a, b the lower edge) with per-corner normals, one colour and bottom / top wind weights (u0..u1: the part of the texture's width)
  quad(P, Nn, col, w0, w1, u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
    const i = this.pos.length / 3, U = [u0, v0, u1, v0, u1, v1, u0, v1];
    for (let k = 0; k < 4; k++) {
      this.pos.push(P[k][0], P[k][1], P[k][2]); this.nor.push(Nn[k][0], Nn[k][1], Nn[k][2]);
      this.uv.push(U[k * 2], U[k * 2 + 1]); this.col.push(col[0], col[1], col[2]); this.wind.push(k < 2 ? w0 : w1);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(this.wind, 1));
    g.setIndex(this.idx);
    return g;
  }
}
class Wood {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; }
  // A tube through pts with a radius per point. UV: metres round the girth, metres along.
  tube(pts, rad, sides = 6) {
    const i0 = this.pos.length / 3, n = pts.length;
    let along = 0, rx = 1, ry = 0, rz = 0;
    const t0 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
    if (Math.abs(t0[0]) > Math.abs(t0[1])) { rx = 0; ry = 1; }
    for (let k = 0; k < n; k++) {
      const a = pts[Math.max(0, k - 1)], c = pts[Math.min(n - 1, k + 1)];
      let tx = c[0] - a[0], ty = c[1] - a[1], tz = c[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let ax = ty * rz - tz * ry, ay = tz * rx - tx * rz, az = tx * ry - ty * rx;
      const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
      if (k) along += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
      for (let s = 0; s <= sides; s++) {
        const an = (s / sides) * 6.2832, cs = Math.cos(an), sn = Math.sin(an), nx = ax * cs + bx * sn, ny = ay * cs + by * sn, nz = az * cs + bz * sn;
        this.pos.push(pts[k][0] + nx * rad[k], pts[k][1] + ny * rad[k], pts[k][2] + nz * rad[k]);
        this.nor.push(nx, ny, nz); this.uv.push(an * rad[0], along);
      }
    }
    for (let k = 0; k < n - 1; k++) for (let s = 0; s < sides; s++) {
      const a = i0 + k * (sides + 1) + s, c = a + sides + 1;
      this.idx.push(c, a, a + 1, c, a + 1, c + 1);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

// One vegetation set for a map build: add plants, then flush(b).
export function createFlora(o = {}) {
  const L = { broad: new Cards(), shrub: new Cards(), bamboo: new Cards(), grass: new Cards() };
  if (o.village) L.banana = new Cards();
  const bark = new Wood(), culm = new Wood(), farBark = new Wood(); // farBark: trunks beyond the play area, outside its baked light (they came out black)
  const rooted = []; // { x, z, y }: where each trunk's base is, for the grounding test

  // The same clump as leafy shoots: smaller cards that stand on the twigs and point out of the crown.
  function sprays(tex, p, r, n, card, C, tone, wind, rnd) {
    const len = Math.max(SPRAY.min, card * SPRAY.share), m = Math.max(2, Math.round(n * SPRAY.count * Math.min(1, (card * SPRAY.share / len) ** 2)));
    for (let i = 0; i < m; i++) {
      const d = ball(rnd), rr = 0.3 + 0.72 * Math.sqrt(rnd()), at = [0, 1, 2].map((k) => p[k] + d[k] * r[k] * rr);
      const P = sprayCard(rnd, at, d, len * (0.7 + 0.6 * rnd()));
      const Nn = P.map((q) => norm([q[0] - C[0], q[1] - C[1] + 0.35 * r[1], q[2] - C[2]]));
      const t = tone * (0.46 + 0.6 * rr) * (0.82 + 0.3 * (d[1] * 0.5 + 0.5)), h1 = rnd();
      L[tex].quad(P, Nn, [t * (0.9 + 0.25 * h1), t, t * (0.8 + 0.3 * rnd())], wind * SPRAY.sway, wind);
    }
  }

  // A clump of n leaf cards inside the ellipsoid (rx, ry, rz) round (x, y, z). C: the centre the
  // shading normals radiate from (the crown's, so a whole tree shades as one volume).
  function puff(tex, x, y, z, rx, ry, rz, n, rnd, o = {}) {
    const C = o.centre || [x, y - ry * 0.3, z], tone = o.tone ?? 1, wind = o.wind ?? 0.7, hs0 = (o.card ?? 0.66) * Math.min(rx, rz);
    if (tex !== 'bamboo') { sprays(tex, [x, y, z], [rx, ry, rz], n, hs0 * 1.8, C, tone, wind, rnd); return; }
    for (let i = 0; i < n; i++) {
      const d = ball(rnd), rr = 0.3 + 0.78 * rnd(), cx = x + d[0] * rx * rr, cy = y + d[1] * ry * rr, cz = z + d[2] * rz * rr;
      const nn = norm([d[0] + (rnd() - 0.5) * 1.6, d[1] * 0.6 + (rnd() - 0.5) * 1.2, d[2] + (rnd() - 0.5) * 1.6]);
      const u = norm([nn[1] * 0 - nn[2], 0.25 * (rnd() - 0.5), nn[0]]), v = norm([nn[1] * u[2] - nn[2] * u[1], nn[2] * u[0] - nn[0] * u[2], nn[0] * u[1] - nn[1] * u[0]]);
      const hs = hs0 * (0.55 + 0.75 * rnd()) * (rr > 0.8 ? 0.7 : 1), P = [], Nn = [];
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [cx + (u[0] * su + v[0] * sv) * hs, cy + (u[1] * su + v[1] * sv) * hs, cz + (u[2] * su + v[2] * sv) * hs];
        P.push(p); Nn.push(norm([(p[0] - C[0]), (p[1] - C[1]) + 0.35 * ry, (p[2] - C[2])]));
      }
      const t = tone * (0.50 + 0.55 * rr) * (0.82 + 0.3 * (d[1] * 0.5 + 0.5)), h1 = rnd();
      L[tex].quad(P, Nn, [t * (0.9 + 0.25 * h1), t, t * (0.8 + 0.3 * rnd())], wind, wind);
    }
  }

  // A limb from p along dir: n segments, wandering by `wob`, turning up by `lift`. -> its points
  function limb(rnd, p, dir, len, r0, r1, n, wob, lift, sides) {
    const pts = [p], rad = [r0];
    let d = norm(dir), q = p;
    for (let i = 1; i <= n; i++) {
      d = norm([d[0] + (rnd() - 0.5) * wob, d[1] + (rnd() - 0.5) * wob * 0.6 + lift, d[2] + (rnd() - 0.5) * wob]);
      q = [q[0] + d[0] * len / n, q[1] + d[1] * len / n, q[2] + d[2] * len / n];
      pts.push(q); rad.push(r0 + (r1 - r0) * (i / n));
    }
    bark.tube(pts, rad, sides);
    return { pts, dir: d };
  }

  // kind 'banyan': short stout trunk, wide dense crown, hanging roots. 'broad': a village fruit tree.
  // h: height of the first fork above y; R: crown radius.
  // low false: the lower limbs have been taken off (a crown lifted clear of the lane).
  function tree(kind, x, y, z, seed, h, R, r, low = true) {
    const rnd = rng(Math.round(seed * 97) + 3), big = kind === 'banyan', top = [x + (rnd() - 0.5) * 0.3, y + h, z + (rnd() - 0.5) * 0.3];
    const C = [x, y + h + R * 0.42, z];
    rooted.push({ x, z, y: y - 0.4 });
    bark.tube([[x, y - 0.4, z], [x, y + 0.12, z], [x + (top[0] - x) * 0.4, y + h * 0.45, z + (top[2] - z) * 0.4], top], [r * 2.2, r * 1.4, r, r * 0.78], big ? 9 : 7);
    for (let i = 0; i < (low ? 3 : 0); i++) { // lower branches off the trunk, so the crown starts below the fork
      const f = 0.5 + rnd() * 0.42, a = rnd() * 6.283, p = [x + (top[0] - x) * f * 0.6, y + h * f, z + (top[2] - z) * f * 0.6];
      const e = limb(rnd, p, [Math.cos(a), 0.5, Math.sin(a)], R * (0.4 + rnd() * 0.3), r * 0.36, r * 0.08, 3, 0.35, 0.05, 4).pts[3];
      puff('broad', e[0], e[1], e[2], R * 0.3, R * 0.22, R * 0.3, 5, rnd, { centre: C, wind: 0.9 });
    }
    if (big) for (let i = 0; i < 5; i++) { // buttress roots
      const a = i * 1.257 + rnd(), l = r * (1.6 + rnd() * 1.5);
      bark.tube([[x + Math.cos(a) * r * 0.6, y + 0.75, z + Math.sin(a) * r * 0.6], [x + Math.cos(a) * (r + l * 0.4), y + 0.22, z + Math.sin(a) * (r + l * 0.4)], [x + Math.cos(a) * (r + l), y - 0.12, z + Math.sin(a) * (r + l)]], [r * 0.34, r * 0.24, r * 0.1], 5);
    }
    const nl = big ? 7 : 5;
    for (let i = 0; i <= nl; i++) {
      const lead = i === nl, a = (i / nl) * 6.283 + rnd() * 0.7, el = lead ? 1.35 : 0.42 + rnd() * 0.5;
      const dir = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], len = R * (lead ? 0.6 : 0.62 + rnd() * 0.22);
      const main = limb(rnd, top, dir, len, r * 0.5, r * 0.2, 4, 0.32, 0.05, 6), e = main.pts[main.pts.length - 1];
      const nt = big ? 3 : 2;
      for (let k = 0; k < nt; k++) {
        const from = k === 0 ? e : main.pts[2 + (k % 2)];
        const td = norm([main.dir[0] + (rnd() - 0.5) * 1.3, main.dir[1] * 0.5 + 0.25 + rnd() * 0.4, main.dir[2] + (rnd() - 0.5) * 1.3]);
        const tw = limb(rnd, from, td, R * (0.26 + rnd() * 0.16), r * 0.2, r * 0.05, 3, 0.4, 0.06, 4), q = tw.pts[tw.pts.length - 1];
        const pr = R * (0.26 + rnd() * 0.1);
        puff('broad', q[0], q[1], q[2], pr, pr * 0.72, pr, big ? 7 : 6, rnd, { centre: C, wind: 0.85 });
        // twigs past the clump and a second layer of small leaves on them, so the edge of the crown is leaves, not cards
        for (let t = 0; t < 3; t++) {
          const sd = norm([td[0] + (rnd() - 0.5) * 1.8, td[1] * 0.4 + (rnd() - 0.3) * 0.9, td[2] + (rnd() - 0.5) * 1.8]);
          const sp = limb(rnd, q, sd, pr * (0.7 + rnd() * 0.5), r * 0.05, r * 0.015, 2, 0.5, 0.02, 3), e2 = sp.pts[2];
          puff('broad', e2[0], e2[1], e2[2], pr * 0.5, pr * 0.4, pr * 0.5, 4, rnd, { centre: C, wind: 1, card: 0.55, tone: 1.08 });
        }
        const m = tw.pts[1];
        puff('broad', m[0], m[1] + 0.1, m[2], pr * 0.8, pr * 0.6, pr * 0.8, 4, rnd, { centre: C, wind: 0.7 });
      }
      if (big && !lead && rnd() < 0.8) { // aerial roots hanging off the limb
        const m = main.pts[2 + Math.floor(rnd() * 2)], low = y + 0.3 + rnd() * 1.6;
        for (let k = 0; k < 2; k++) { const ox = (rnd() - 0.5) * 0.5, oz = (rnd() - 0.5) * 0.5; bark.tube([[m[0] + ox, m[1], m[2] + oz], [m[0] + ox * 1.3, (m[1] + low) / 2, m[2] + oz * 1.3], [m[0] + ox * 1.2, low + k * 0.5, m[2] + oz * 1.2]], [0.022, 0.016, 0.008], 3); }
      }
    }
    puff('broad', C[0], C[1] + R * 0.1, C[2], R * 0.7, R * 0.42, R * 0.7, big ? 16 : 12, rnd, { centre: C, wind: 0.8, tone: 0.85 });
  }

  // Bamboo clump: leaning culms with sprays of long leaves in the upper half.
  function bamboo(x, yAt, z, rnd, n = 9, hh = [5, 8.5]) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, r = 0.12 + rnd() * 0.45, bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r, h = hh[0] + rnd() * (hh[1] - hh[0]), y = yAt(bx, bz);
      const lx = Math.cos(a) * (0.5 + rnd() * 1.2), lz = Math.sin(a) * (0.5 + rnd() * 1.2), at = (t) => [bx + lx * t * t, y - 0.1 + h * t, bz + lz * t * t];
      culm.tube([at(0), at(0.3), at(0.6), at(0.85), at(1)], [0.04, 0.036, 0.03, 0.02, 0.008], 5);
      for (let k = 0; k < 7; k++) { const t = 0.42 + rnd() * 0.58, p = at(t), pr = 0.55 + rnd() * 0.4; puff('bamboo', p[0], p[1], p[2], pr, pr * 0.8, pr, 2, rnd, { wind: 1, card: 0.9, tone: 0.95 }); }
    }
  }
  // One bare cane (bamboo culm) of height h standing on y, with a spray of leaves over its upper part.
  function cane(x, y, z, h, rnd) {
    const lx = (rnd() - 0.5) * 1.6, lz = (rnd() - 0.5) * 1.6, at = (t) => [x + lx * t * t, y - 0.1 + h * t, z + lz * t * t];
    culm.tube([at(0), at(0.35), at(0.7), at(1)], [0.04, 0.034, 0.024, 0.008], 5);
    for (let k = 0; k < 5; k++) { const p = at(0.45 + rnd() * 0.55), pr = 0.55 + rnd() * 0.4; puff('bamboo', p[0], p[1], p[2], pr, pr * 0.8, pr, 2, rnd, { wind: 1, card: 0.9, tone: 0.95 }); }
  }
  const shrub = (x, y, z, r, rnd, tone = 1) => puff('shrub', x, y + r * 0.5, z, r, r * 0.7, r, Math.max(5, Math.round(r * 9)), rnd, { wind: 0.5, tone });

  // A grass clump: crossed upright cards w wide and h tall standing on y.
  // One clump of sort sp (0 fine, 1 broad, 2 seeded stalks, 3 weed; see leafTexture): two or three crossed cards.
  function grass(x, y, z, h, w, rnd, tone = 1, sp = 0, cards = sp === 1 ? 3 : 2) {
    // a card much wider than it is tall squashes its blades into stubs: such a clump is two narrower ones side by side
    const parts = w > h * GRASS_WIDE * 1.3 ? 2 : 1, wide = parts > 1 ? Math.max(w * 0.55, h * GRASS_WIDE) : w, turn = rnd() * 6.283;
    for (let q = 0; q < parts; q++) {
      const off = parts > 1 ? (q - 0.5) * w * 0.5 : 0;
      clump(x + Math.cos(turn) * off, y, z + Math.sin(turn) * off, h * (q ? 0.8 : 1), wide, rnd, tone, sp, Math.max(2, cards)); // one card alone shows as a strip
    }
  }
  function clump(x, y, z, h, w, rnd, tone, sp, n) {
    const up = [0, 1, 0];
    for (let k = 0; k < n; k++) {
      const a = rnd() * 3.1416 + k * 3.1416 / n, hk = h * (0.7 + 0.5 * rnd()), dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2, lx = (rnd() - 0.5) * 0.4 * hk, lz = (rnd() - 0.5) * 0.4 * hk;
      const t = tone * (0.7 + 0.55 * rnd()), dry = rnd(), f = rnd() < 0.5 ? 1 : 0;
      L.grass.quad([[x - dx, y - 0.03, z - dz], [x + dx, y - 0.03, z + dz], [x + dx + lx, y + hk, z + dz + lz], [x - dx + lx, y + hk, z - dz + lz]], [up, up, up, up],
        [t * (0.95 + 0.3 * dry * dry), t, t * 0.85], 0, 1, (sp + f) / 4, (sp + 1 - f) / 4);
    }
  }

  // Stand-ins for the sphere / tube prototypes the older builders `put` (src/namwai_backdrop.js Tris).
  const crowns = (tex, rnd, tone = 1, dense = 1) => ({
    put(proto, sx, sy, sz, ry, x, y, z) {
      const cnt = o.village ? Math.max(3, Math.round(Math.min(8, 2 + sx * 1.7) * dense)) : Math.max(3, Math.round(Math.min(12, 2.5 + sx * 2.2) * dense));
      puff(tex, x, y, z, sx * 1.08, sy * 1.1, sz * 1.08, cnt, rnd, { tone, wind: 0.75, card: o.village && sx > 1.3 ? 0.78 : undefined });
    },
  });
  const trunks = (r) => ({
    put(proto, sx, sy, sz, ry, x, y, z) { rooted.push({ x, z, y: y - sy / 2 }); farBark.tube([[x, y - sy / 2, z], [x + 0.06 * sy * Math.sin(x), y, z + 0.05 * sy * Math.cos(z)], [x, y + sy / 2, z]], [r * 1.25 * sx, r * sx, r * 0.8 * sx], o.village ? 4 : 6); },
  });

  function flush(b) {
    if (bark.idx.length) b.add(nwMat('bark', [0.33, 0.30, 0.27], [0, 0, 1, 0.3]), bark.geo());
    if (farBark.idx.length) b.add(nwMat('bark', [0.33, 0.30, 0.27], [0, 0, 1, 0.3], { key: 'far', userData: { giHooked: true, noAOMesh: true } }), farBark.geo());
    if (culm.idx.length) b.add(nwMat('bark', [0.36, 0.44, 0.17], [1, 0, 1, 0.6]), culm.geo());
    for (const k of Object.keys(L)) if (L[k].idx.length) b.add(leafMat(k, o.village, o.fine), L[k].geo());
  }
  return { puff, tree, bamboo, cane, shrub, grass, crowns, trunks, flush, rooted, ...(o.village ? bigLeafPlants(L.banana, bark, rooted) : {}) };
}

// Grass over the open ground of the play area: lawn-height clumps on the turf, taller weeds in the
// corners nobody walks, at the foot of the house walls and along the edges of the paths.
export function scatterGrass(flora, L, site, tries = 2400) {
  const B = L.bounds, g = L.ground, N = L.nullah, rnd = rng(9143);
  const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
  const patch = (x, z) => { const ix = Math.floor(x / 7), iz = Math.floor(z / 7), fx = x / 7 - ix, fz = z / 7 - iz;
    return (hash(ix, iz) * (1 - fx) + hash(ix + 1, iz) * fx) * (1 - fz) + (hash(ix, iz + 1) * (1 - fx) + hash(ix + 1, iz + 1) * fx) * fz; };
  let n = 0;
  for (let i = 0; i < (nwOn('grass') ? tries : 0); i++) {
    const x = B.minX - 1.5 + rnd() * (B.maxX - B.minX + 3), z = B.minZ - 1.5 + rnd() * (B.maxZ - B.minZ + 3), r = rnd(), r2 = rnd();
    if (x > N.x0 - 0.4 && x < N.x1 + 0.4 && z > N.z0 - 0.4 && z < N.z1 + 0.4) continue;
    const way = site.wayAt(x, z), d = site.distAt(x, z), bare = site.bareAt(x, z);
    if (way < 0.12 || d < 0.18) continue;
    const foot = d < 0.55 || way < 0.4;
    if (!foot && r > Math.max((1 - bare) * 1.15, 0.1)) continue;
    if (foot && r > 0.5) continue;
    // sorts grow in patches: seeded stalks and broad tufts where nobody walks, weeds at the foot of
    // walls and beside paths, fine blades on the trodden turf, and worn gaps with nothing at all
    const wild = patch(x, z), worn = patch(z * 2.9 + 40, x * 2.9), tall = !foot && wild > 0.6 && bare < 0.2;
    if (!foot && !tall && worn < 0.36) continue;
    const sp = foot ? (r2 < 0.55 ? 3 : 1) : tall ? (r2 < 0.28 ? 2 : 1) : worn > 0.7 && r2 < 0.5 ? 1 : r2 < 0.12 ? 3 : 0, y = g.heightAt(x, z);
    if (Math.abs(g.heightAt(x + 0.4, z) - y) + Math.abs(g.heightAt(x, z + 0.4) - y) > 0.25) continue;
    const h = [0.14 + r2 * 0.14, 0.26 + r * 0.3, 0.6 + r * 0.45, 0.16 + r * 0.22][sp] * (tall ? 1.25 : 1);
    flora.grass(x, y, z, h, sp === 2 ? 0.4 + r * 0.2 : 0.45 + rnd() * 0.3, rnd, tall ? 0.9 : 1, sp);
    n++;
  }
  // weeds out of the joint where a lane or the road meets the ground beside it
  for (let i = 0; i < (nwOn('grass') ? tries * 0.5 : 0); i++) {
    const x = B.minX + rnd() * (B.maxX - B.minX), z = B.minZ + rnd() * (B.maxZ - B.minZ), r2 = rnd(), way = site.wayAt(x, z);
    if (way < 0.03 || way > 0.16 || site.distAt(x, z) < 0.3) continue;
    flora.grass(x, g.heightAt(x, z), z, 0.1 + r2 * 0.2, 0.3 + r2 * 0.25, rnd, 0.92, r2 < 0.6 ? 3 : 0, r2 < 0.3 ? 2 : 1);
    n++;
  }
  // the uncut band just beyond the boundary wall: taller, on the surroundings' own ground
  const H = L.surfaceY, M = 11;
  for (let i = 0; H && i < (nwOn('grass') ? tries * 0.22 : 0); i++) {
    const x = B.minX - M + rnd() * (B.maxX - B.minX + 2 * M), z = B.minZ - M + rnd() * (B.maxZ - B.minZ + 2 * M), r2 = rnd();
    if (x > B.minX - 1.6 && x < B.maxX + 1.6 && z > B.minZ - 1.6 && z < B.maxZ + 1.6) continue;
    if (L.backdrop && L.backdrop.some((h) => Math.abs(h.cx - x) < 7 && Math.abs(h.cz - z) < 7)) continue;
    const y = H(x, z);
    if (y < 0.25 || Math.abs(H(x + 0.5, z) - y) + Math.abs(H(x, z + 0.5) - y) > 0.45) continue;
    flora.grass(x, y, z, 0.45 + r2 * 0.6, 0.6 + r2 * 0.3, rnd, 0.85, r2 < 0.25 ? 2 : 1, 2); // two cards: nobody stands in it
    n++;
  }
  return n;
}

// The vegetation set of layout L (made on first use, so each builder also runs on its own).
export const floraOf = (L) => L.flora || (L.flora = createFlora({ village: true }));
