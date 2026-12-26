// Turf: what makes ground-level grass read as a lawn and not as a painted sheet. Map-neutral; a map supplies
// where its turf is and how its ground shader gets its base colour.
//
//   1. turfMaskData(opts)   a mask over the map (pure): how far inside the turf each point is, where it is trodden
//                           bare, and the ground height (for the blades).
//   2. TURF_GLSL            fragment helpers for the map's own lawn shader: patchy colour (lush clumps, dry
//                           drifts), a ragged bare band where the turf meets paving or anything standing on it, a
//                           dry fringe behind that, trodden paths. The map passes the base colour (its scan or its
//                           procedural lawn) and three samples of any tiling noise.
//   3. createTurfBlades()   sparse blade tufts near the camera, one instanced draw: a grid of tufts that wraps
//                           round the camera, each standing on the mask's height and scaled by the mask (none on
//                           bare ground, none outside the turf), fading out with distance. For the desktop tiers
//                           that can afford it; the caller decides when it is visible.
//
// Mask layout (RGBA8, row j covers z = z0 + (j + .5) cell): R = metres inside the turf / `edge` (0 at the edge),
// G = trodden (1 = bare), B and A = height as 16 bits over [yMin, yMin + ySpan] (read unfiltered).
import * as THREE from 'three';

export const TURF = Object.freeze({
  cell: 0.4,        // m per mask texel
  edge: 1.6,        // m over which R runs from 0 (edge) to 1
  tread: 0.45,      // m of wear round anything that stands on the turf
  tufts: 7000,      // blade tufts in the wrapping grid
  blades: 4,        // blades per tuft (one triangle each)
  size: 24,         // m, side of the wrapping grid (tufts are seen out to size / 2)
  height: [0.07, 0.17], // m, blade length range
  width: 0.018,     // m, blade width at the root
  spread: 0.05,     // m, how far a tuft's blades stand from its centre
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// opts: { bounds: { minX, maxX, minZ, maxZ }, turfAt(x, z) -> ground y where there is turf, else null,
//         solids: [{ minX, minY, minZ, maxX, maxY, maxZ }] things that may stand on the turf (optional),
//         paths: [[x0, z0, x1, z1, width]] trodden lines (optional), cell, edge, tread }
// Returns { data, nx, nz, x0, z0, cell, edge, yMin, ySpan, turf (texel count) }.
export function turfMaskData(opts) {
  const cell = opts.cell || TURF.cell, edge = opts.edge || TURF.edge, tread = opts.tread ?? TURF.tread, B = opts.bounds;
  const x0 = B.minX, z0 = B.minZ, nx = Math.max(1, Math.ceil((B.maxX - B.minX) / cell)), nz = Math.max(1, Math.ceil((B.maxZ - B.minZ) / cell));
  const n = nx * nz, H = new Float32Array(n), on = new Uint8Array(n), stood = new Uint8Array(n);
  let yMin = Infinity, yMax = -Infinity, turf = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const y = opts.turfAt(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
    if (y === null || y === undefined) continue;
    const q = j * nx + i;
    on[q] = 1; H[q] = y; turf++;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  if (!turf) { yMin = 0; yMax = 1; }
  // anything standing on the turf takes its footprint out of it
  for (const c of opts.solids || []) {
    const i0 = Math.max(0, Math.floor((c.minX - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((c.maxX - x0) / cell));
    const j0 = Math.max(0, Math.floor((c.minZ - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((c.maxZ - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const q = j * nx + i;
      if (on[q] && c.minY < H[q] + 0.35 && c.maxY > H[q] + 0.04) stood[q] = 1;
    }
  }
  // distance to the nearest texel that is not turf (two-pass chamfer), and to the nearest footprint
  const far = 1e6, dist = (blocked) => {
    const d = new Float32Array(n);
    for (let q = 0; q < n; q++) d[q] = blocked(q) ? 0 : far;
    const relax = (q, i, j, di, dj, w) => {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) return;
      const v = d[jj * nx + ii] + w;
      if (v < d[q]) d[q] = v;
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; relax(q, i, j, -1, 0, 1); relax(q, i, j, 0, -1, 1); relax(q, i, j, -1, -1, 1.414); relax(q, i, j, 1, -1, 1.414); }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const q = j * nx + i; relax(q, i, j, 1, 0, 1); relax(q, i, j, 0, 1, 1); relax(q, i, j, 1, 1, 1.414); relax(q, i, j, -1, 1, 1.414); }
    return d;
  };
  const dEdge = dist((q) => !on[q]), dStood = tread > 0 && stood.some((v) => v) ? dist((q) => !!stood[q]) : null;
  // heights spread two texels past the turf, so a filtered read at the edge still stands on the lawn
  const Hs = Float32Array.from(H), known = Uint8Array.from(on);
  for (let pass = 0; pass < 2; pass++) {
    const prev = Uint8Array.from(known);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i;
      if (prev[q]) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz || !prev[jj * nx + ii]) continue;
        Hs[q] = Hs[jj * nx + ii]; known[q] = 1;
        break;
      }
    }
  }
  const ySpan = Math.max(1, yMax - yMin), data = new Uint8Array(n * 4);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const q = j * nx + i, x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    let worn = 0;
    if (on[q]) {
      if (stood[q]) worn = 1;
      else if (dStood) worn = clamp01(1 - (dStood[q] * cell - cell * 0.5) / tread);
      for (const [ax, az, bx, bz, w] of opts.paths || []) {
        const dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / Math.max(1e-6, dx * dx + dz * dz));
        worn = Math.max(worn, clamp01(1.3 - Math.hypot(x - ax - dx * t, z - az - dz * t) / (w * 0.5)));
      }
    }
    const h16 = Math.round(clamp01(((known[q] ? Hs[q] : yMin) - yMin) / ySpan) * 65535);
    data[q * 4] = on[q] ? Math.round(clamp01((dEdge[q] - 0.5) * cell / edge) * 255) : 0;
    data[q * 4 + 1] = Math.round(worn * 255);
    data[q * 4 + 2] = h16 >> 8;
    data[q * 4 + 3] = h16 & 255;
  }
  return { data, nx, nz, x0, z0, cell, edge, yMin, ySpan, turf };
}

// CPU read of the mask at a world point: { inside (m, 0 outside the turf), worn 0..1, y } (nearest texel).
export function turfMaskAt(mask, x, z) {
  const i = Math.floor((x - mask.x0) / mask.cell), j = Math.floor((z - mask.z0) / mask.cell);
  if (i < 0 || j < 0 || i >= mask.nx || j >= mask.nz) return { inside: 0, worn: 0, y: mask.yMin };
  const p = (j * mask.nx + i) * 4, d = mask.data;
  return { inside: (d[p] / 255) * mask.edge, worn: d[p + 1] / 255, y: mask.yMin + ((d[p + 2] * 256 + d[p + 3]) / 65535) * mask.ySpan };
}

// Uniforms shared by a map's lawn shader and its blades. One mask at a time (the loaded map's).
export const TURF_UNIFORMS = {
  turfMask: { value: null },
  turfXf: { value: new THREE.Vector4(0, 0, 0, 0) },   // x0, z0, 1 / width, 1 / depth
  turfY: { value: new THREE.Vector4(0, 1, TURF.edge, 0) }, // yMin, ySpan, edge (m), mask present (0 / 1)
};
const blank = () => {
  const t = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
};

// Binds a mask (turfMaskData) to TURF_UNIFORMS; null unbinds (every point then reads as deep inside the turf).
let bound = null;
export function bindTurfMask(mask) {
  if (bound) bound.dispose();
  bound = null;
  if (!TURF_UNIFORMS.turfMask.value || !mask) TURF_UNIFORMS.turfMask.value = blank();
  if (!mask) { TURF_UNIFORMS.turfY.value.w = 0; return null; }
  const t = new THREE.DataTexture(mask.data, mask.nx, mask.nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  bound = t;
  TURF_UNIFORMS.turfMask.value = t;
  TURF_UNIFORMS.turfXf.value.set(mask.x0, mask.z0, 1 / (mask.nx * mask.cell), 1 / (mask.nz * mask.cell));
  TURF_UNIFORMS.turfY.value.set(mask.yMin, mask.ySpan, mask.edge, 1);
  return t;
}
if (!TURF_UNIFORMS.turfMask.value) TURF_UNIFORMS.turfMask.value = blank();

// Shared by the lawn shader and the blades: the patchy tone of a lawn. a, b: samples of a tiling noise at about
// 50 m and 8 m per tile.
const PATCH = `
vec3 turfPatch(vec3 base,vec4 a,vec4 b){
  float lush=smoothstep(.36,.70,a.r*.55+b.g*.45), dry=smoothstep(.52,.84,a.b*.5+b.r*.5)*(1.-.6*lush);
  vec3 c=base*mix(vec3(1.),vec3(.60,.78,.52),lush*.8);
  return mix(c,base*vec3(1.70,1.38,.78),dry*.7);
}
`;
// Fragment helpers. turfShade(base, p, a, b, c, bare): p world xz (m); a, b, c noise samples at about 50 m, 8 m
// and 1 m per tile; returns the lawn colour and sets `bare` (0 grass .. 1 trodden earth) for the caller's
// roughness and relief.
export const TURF_GLSL = `
uniform sampler2D turfMask; uniform vec4 turfXf, turfY;
` + PATCH + `
vec3 turfShade(vec3 base,vec2 p,vec4 a,vec4 b,vec4 c,out float bare){
  vec4 m=mix(vec4(1.,0.,0.,0.),texture2D(turfMask,(p-turfXf.xy)*turfXf.zw),turfY.w);
  vec3 col=turfPatch(base,a,b);
  float inside=m.r*turfY.z+(c.g-.5)*.34+(b.a-.5)*.50;               // metres inside the turf, made ragged
  float edgeBare=1.-smoothstep(.06,.34,inside);
  float fringe=(1.-smoothstep(.28,1.05,inside))*(1.-edgeBare);
  float trod=smoothstep(.34,.80,m.g*(.75+.5*b.g)+(c.r-.5)*.5+(b.b-.5)*.35);
  bare=clamp(max(edgeBare,trod),0.,1.);
  col=mix(col,base*vec3(1.55,1.28,.78),fringe*.5);
  vec3 soil=mix(vec3(.078,.057,.036),vec3(.135,.104,.068),c.b)*(.8+.4*b.r);
  return mix(col,soil,bare*.92);
}
`;

// One tuft: `blades` single-triangle blades leaning out from the centre, heights in the unit range (scaled per
// tuft in the vertex shader). position = offset from the tuft's centre; uv.y = 0 at the root, 1 at the tip.
export function tuftGeometry(blades = TURF.blades, width = TURF.width, spread = TURF.spread) {
  const pos = [], uv = [], nor = [];
  for (let k = 0; k < blades; k++) {
    const a = (k / blades) * Math.PI * 2 + 0.7 * k, r = spread * (0.35 + 0.65 * ((k * 0.618) % 1)), cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const fa = a * 1.9 + 1.1, wx = Math.cos(fa) * width / 2, wz = Math.sin(fa) * width / 2, h = 0.7 + 0.3 * ((k * 0.382 + 0.2) % 1), lean = 0.35 * h;
    pos.push(cx - wx, 0, cz - wz, cx + wx, 0, cz + wz, cx + Math.cos(a) * lean * 0.3, h, cz + Math.sin(a) * lean * 0.3);
    uv.push(0, 0, 1, 0, 0.5, 1);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// Tuft places in the wrapping grid: [x, z, turn, size] each, jittered on a grid so no two stand together.
export function tuftPlaces(count = TURF.tufts, size = TURF.size, seed = 7) {
  const side = Math.ceil(Math.sqrt(count)), step = size / side, out = new Float32Array(count * 4);
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let k = 0; k < count; k++) {
    const i = k % side, j = Math.floor(k / side);
    out[k * 4] = (i + rnd()) * step; out[k * 4 + 1] = ((j % side) + rnd()) * step;
    out[k * 4 + 2] = rnd() * Math.PI * 2; out[k * 4 + 3] = rnd();
  }
  return out;
}

const VS_DECL = `
attribute vec4 tuft; uniform sampler2D turfMask, turfNoise; uniform vec4 turfXf, turfY, turfCam, turfLook; uniform vec3 turfTint;
varying vec3 vTurfCol;
` + PATCH;
// before the world position is taken: place the tuft on the wrapped grid, stand it on the mask's height
const VS_BODY = `
{ vec2 tp=mod(tuft.xy-turfCam.xy,turfCam.z)+turfCam.xy-.5*turfCam.z;
  vec2 tuv=(tp-turfXf.xy)*turfXf.zw; vec4 tm=texture2D(turfMask,tuv);
  vec4 th=texelFetch(turfMask,ivec2(clamp(tuv,0.,.9999)*vec2(textureSize(turfMask,0))),0);
  float ty=turfY.x+(th.b*255.*256.+th.a*255.)/65535.*turfY.y;
  vec4 na=texture2D(turfNoise,tp*.021+.17), nb=texture2D(turfNoise,tp*.083+.61);
  float inField=step(0.,tuv.x)*step(tuv.x,1.)*step(0.,tuv.y)*step(tuv.y,1.)*turfY.w;
  float reach=length(tp-turfCam.xy)/(.5*turfCam.z);
  float grow=inField*smoothstep(.34,.62,tm.r*turfY.z+(nb.a-.5)*.3)*(1.-smoothstep(.15,.5,tm.g))*(1.-smoothstep(.55,.98,reach));
  grow*=step(.4*(1.-smoothstep(.25,.6,nb.g)),tuft.w);                 // thinner where the lawn is poor
  float len=mix(turfLook.x,turfLook.y,fract(tuft.w*7.31))*(.75+.5*nb.g)*grow;
  float cs=cos(tuft.z), sn=sin(tuft.z);
  vec3 q=vec3(position.x*cs-position.z*sn,position.y*len,position.x*sn+position.z*cs);
  float sway=sin(turfCam.w*1.9+tp.x*.83+tp.y*.61)+.5*sin(turfCam.w*3.1+tp.x*2.1);
  q.xz+=vec2(.6,.35)*sway*turfLook.z*position.y*len*4.;
  q.xz*=step(.001,grow);
  transformed=vec3(tp.x,ty,tp.y)+q;
  vec3 c=turfPatch(turfTint,na,nb)*(.82+.36*fract(tuft.w*3.17));
  vTurfCol=c*mix(.50,1.12,uv.y); }
`;

// opts: { noise (tiling RGBA texture), tint: [r, g, b] linear lawn colour, hook(material, key, extra) (the map's
//         material hook that adds its light and fog, optional), tufts, size, height, wind }
// Returns { mesh, update(camera, time), dispose() }. The mask is the one bound with bindTurfMask.
export function createTurfBlades(opts = {}) {
  const count = opts.tufts || TURF.tufts, size = opts.size || TURF.size, [h0, h1] = opts.height || TURF.height;
  const base = tuftGeometry(), geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, base.attributes[k]);
  geo.setAttribute('tuft', new THREE.InstancedBufferAttribute(tuftPlaces(count, size), 4));
  geo.instanceCount = count;
  const U = {
    ...TURF_UNIFORMS,
    turfNoise: { value: opts.noise || null },
    turfCam: { value: new THREE.Vector4(0, 0, size, 0) },
    turfLook: { value: new THREE.Vector4(h0, h1, opts.wind ?? 0.012, 0) },
    turfTint: { value: new THREE.Color(...(opts.tint || [0.12, 0.19, 0.05])) },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
  const compile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + VS_DECL)
      .replace(/(vWPosAO\s*=)/, VS_BODY + '$1');
    if (!s.vertexShader.includes('vTurfCol=')) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_BODY);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTurfCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=vTurfCol;')
      // a blade is lit as the ground it stands on, from either side
      .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
  };
  if (opts.hook) opts.hook(mat, 'turf-blades', compile);
  else { mat.onBeforeCompile = compile; mat.customProgramCacheKey = () => 'turf-blades'; }
  mat.userData.noShadow = mat.userData.noAOMesh = mat.userData.noMirror = true;
  mat.name = 'Turf blades';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.name = 'turf-blades';
  return {
    mesh, uniforms: U, triangles: count * TURF.blades,
    update(camera, time) { U.turfCam.value.set(camera.position.x, camera.position.z, size, time); },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
