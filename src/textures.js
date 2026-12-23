// Texture sets for the materials: photo-scanned PBR sets (assets_env.js) plus small procedural
// textures with no good photo source (gun metal, fabric, water ripples, macro variation, decals, sprites).
import * as THREE from 'three';

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tileable 2D value noise (lattice period must be <= 256).
export class Noise2D {
  constructor(seed) {
    const rnd = makeRng(seed);
    this.p = new Uint8Array(512);
    this.v = new Float32Array(256);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) { p[i] = i; this.v[i] = rnd(); }
    for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) this.p[i] = p[i & 255];
  }
  get(x, y, period) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % period) + period) % period, x1 = (x0 + 1) % period;
    const y0 = ((yi % period) + period) % period, y1 = (y0 + 1) % period;
    const p = this.p, v = this.v;
    const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
    const a = v[p[p[x0] + y0]], b = v[p[p[x1] + y0]], c = v[p[p[x0] + y1]], d = v[p[p[x1] + y1]];
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  }
  fbm(x, y, period, oct = 5, gain = 0.5) {
    let amp = 1, sum = 0, norm = 0, f = 1;
    for (let o = 0; o < oct; o++) {
      sum += amp * this.get(x * f, y * f, period * f);
      norm += amp; amp *= gain; f *= 2;
    }
    return sum / norm;
  }
}

let maxAniso = 8;
export function setAnisotropy(a) { maxAniso = a; }

function dataTex(data, N, srgb) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = maxAniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// fn(i, u, v, o) fills o.h (height), o.r/g/b (sRGB 0..1), o.rough, o.metal, o.ao
function gen(N, bump, fn) {
  const H = new Float32Array(N * N);
  const C = new Uint8ClampedArray(N * N * 4);
  const R = new Uint8ClampedArray(N * N * 4);
  const Nn = new Uint8Array(N * N * 4);
  const o = { h: 0, r: 0, g: 0, b: 0, rough: 0.8, metal: 0, ao: 1 };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      o.h = 0; o.rough = 0.8; o.metal = 0; o.ao = 1;
      fn(i, x / N, y / N, o);
      H[i] = o.h;
      C[i * 4] = o.r * 255; C[i * 4 + 1] = o.g * 255; C[i * 4 + 2] = o.b * 255; C[i * 4 + 3] = (o.alpha === undefined ? 1 : o.alpha) * 255;
      R[i * 4] = o.ao * 255; R[i * 4 + 1] = o.rough * 255; R[i * 4 + 2] = o.metal * 255; R[i * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < N; y++) {
    const ym = ((y - 1 + N) % N) * N, yp = ((y + 1) % N) * N, y0 = y * N;
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N, xp = (x + 1) % N;
      const nx = -(H[y0 + xp] - H[y0 + xm]) * bump;
      const ny = -(H[yp + x] - H[ym + x]) * bump;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y0 + x) * 4;
      Nn[i] = (nx * il * 0.5 + 0.5) * 255;
      Nn[i + 1] = (ny * il * 0.5 + 0.5) * 255;
      Nn[i + 2] = (il * 0.5 + 0.5) * 255;
      Nn[i + 3] = 255;
    }
  }
  return { map: dataTex(C, N, true), normalMap: dataTex(Nn, N, false), orm: dataTex(R, N, false) };
}

function setRepeat(set, rx, ry) {
  set.map.repeat.set(rx, ry); set.normalMap.repeat.set(rx, ry); set.orm.repeat.set(rx, ry);
  return set;
}

// ---------------------------------------------------------------- materials' texture sets
// Texel density: world UVs are in metres (geo.js), so repeat = 1 / tile size in metres.
// Photo tiles are chosen so features read at human scale: ~16 cm boards, ~29 cm container
// corrugation pitch, ~0.5 m sandstone courses.
const PHOTO_TILE = {
  floor: [3.0, 3.0], // cast concrete; sawn slab joints are drawn in the floor shader (materials.js)
  wall: [2.2, 2.2],
  corr: [2.0, 2.59], // 7 corrugations per tile; one tile spans the container wall height
  wood: [1.5, 1.5],
  planks: [1.6, 1.6],
  sand: [2.4, 2.4],
  stone: [3.0, 3.0],
  asphalt: [2.0, 2.0],
  tread: [0.5, 0.5],
  paint: [1.0, 1.0],
  gravel: [2.4, 2.4],
  plaster: [2.6, 2.6],
  roof: [2.5, 2.5],    // turned 90 degrees below so the tile courses run along the ridge
  brick: [1.0, 1.0],
  cobble: [2.0, 2.0],
};

// A missing photo used to throw and kill boot. A flat procedural set keeps the material slot.
function flatPhotoSet() {
  return gen(4, 0, (i, u, v, o) => {
    o.r = 0.45; o.g = 0.45; o.b = 0.45; o.rough = 0.8; o.metal = 0; o.h = 0;
  });
}

function photoSet(photo, key) {
  const set = photo && photo[key];
  if (set && set.map && set.normalMap && set.orm) return set;
  return flatPhotoSet();
}

// photo: { key: { map, normalMap, orm } } from assets_env.js. Small procedural sets fill the rest.
export function makeTextures(photo) {
  const T = {};
  for (const [key, [w, h]] of Object.entries(PHOTO_TILE)) {
    T[key] = setRepeat(photoSet(photo, key), 1 / w, 1 / h);
  }
  for (const t of [T.roof.map, T.roof.normalMap, T.roof.orm]) t.rotation = Math.PI / 2;

  // --- Gun metal: fine brushed noise, subtle scratches (0.25 m tile).
  {
    const N = 256;
    const nA = new Noise2D(1601), rnd = makeRng(123);
    T.gunmetal = setRepeat(gen(N, 0.7, (i, u, v, o) => {
      const brushed = nA.fbm(u * 3, v * 90, 3, 3);
      const wear = nA.fbm(u * 5 + 4, v * 5 + 1, 5, 4);
      const tone = 0.80 + 0.12 * brushed + 0.12 * wear + (rnd() - 0.5) * 0.03;
      o.r = tone; o.g = tone; o.b = tone;
      o.rough = 0.34 + 0.22 * wear + 0.08 * brushed;
      o.metal = 1; o.h = brushed * 0.25;
    }), 4, 4);
  }

  // --- Woven fabric for sleeves / gloves (0.08 m tile).
  {
    const N = 128;
    T.fabric = setRepeat(gen(N, 2.0, (i, u, v, o) => {
      const wx = Math.sin(u * Math.PI * 2 * 16), wy = Math.sin(v * Math.PI * 2 * 16);
      const w = wx * wy;
      const tone = 0.8 + 0.2 * w;
      o.r = tone; o.g = tone; o.b = tone; o.rough = 0.92; o.h = w * 0.5 + 0.5;
    }), 12.5, 12.5);
  }

  // --- Water ripple normal map (6 m tile), scrolled over time by the water material.
  {
    const N = 512;
    const nA = new Noise2D(2801), nB = new Noise2D(2802);
    const H = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      H[y * N + x] = nA.fbm(u * 6, v * 6, 6, 4) * 0.7 + nB.fbm(u * 18 + 3.3, v * 18 + 1.1, 18, 3) * 0.3;
    }
    const Nn = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) % N, xp = (x + 1) % N, ym = (y - 1 + N) % N, yp = (y + 1) % N;
      const nx = -(H[y * N + xp] - H[y * N + xm]) * 9.0, ny = -(H[yp * N + x] - H[ym * N + x]) * 9.0;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + 1), i = (y * N + x) * 4;
      Nn[i] = (nx * il * 0.5 + 0.5) * 255; Nn[i + 1] = (ny * il * 0.5 + 0.5) * 255; Nn[i + 2] = (il * 0.5 + 0.5) * 255; Nn[i + 3] = 255;
    }
    T.waterN = dataTex(Nn, N, false);
    T.waterN.repeat.set(1 / 6, 1 / 6);
  }
  // --- Macro variation for the floor (non-tiling look): R tone, G wetness, B grime.
  {
    const N = 256;
    const nA = new Noise2D(1801), nB = new Noise2D(1802), nC = new Noise2D(1803);
    const data = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = (y * N + x) * 4;
      data[i] = nA.fbm(u * 4, v * 4, 4, 5) * 255;
      data[i + 1] = nB.fbm(u * 5 + 3.3, v * 5 + 8.1, 5, 4) * 255;
      data[i + 2] = nC.fbm(u * 9, v * 9, 9, 4) * 255;
      data[i + 3] = 255;
    }
    T.macro = dataTex(data, N, false);
  }
  return T;
}

// ---------------------------------------------------------------- canvas-based decals & sprites
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function canvasTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

export function makeDecalTextures() {
  const D = {};
  // bullet hole: dark pit, chipped rim
  {
    const c = canvas(128, 128), g = c.getContext('2d');
    const rnd = makeRng(5);
    g.clearRect(0, 0, 128, 128);
    const rg = g.createRadialGradient(64, 64, 4, 64, 64, 60);
    rg.addColorStop(0, 'rgba(8,8,8,1)'); rg.addColorStop(0.22, 'rgba(14,13,12,0.95)');
    rg.addColorStop(0.45, 'rgba(40,38,35,0.55)'); rg.addColorStop(1, 'rgba(60,58,55,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(20,19,18,0.7)';
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2, r0 = 10 + rnd() * 6, r1 = r0 + 8 + rnd() * 22;
      g.lineWidth = 0.8 + rnd() * 1.4;
      g.beginPath(); g.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
      g.lineTo(64 + Math.cos(a + (rnd() - 0.5) * 0.3) * r1, 64 + Math.sin(a + (rnd() - 0.5) * 0.3) * r1); g.stroke();
    }
    D.hole = canvasTex(c);
  }
  // scorch mark
  {
    const c = canvas(256, 256), g = c.getContext('2d');
    const rnd = makeRng(6);
    const noise = new Noise2D(176);
    const im=g.createImageData?.(256,256);
    if(im?.data) {
      for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
        const u=(x-128)/128, v=(y-128)/128, r=Math.hypot(u,v);
        const n=noise.fbm(8+u*4,8+v*4,16,4), i=(y*256+x)*4;
        const deposit=Math.min(1,Math.max(0,1-r*1.27+(n-.55)*.85));
        im.data[i]=31*n; im.data[i+1]=25*n; im.data[i+2]=21*n;
        im.data[i+3]=238*deposit**1.24;
      }
      g.putImageData(im,0,0);
    }
    for(let j=0;j<11;j++) {
      let a=rnd()*Math.PI*2, r=12+rnd()*16;
      g.strokeStyle='rgba(26,22,20,.58)'; g.lineWidth=.9+rnd()*1.5;
      g.beginPath(); g.moveTo(128+Math.cos(a)*r,128+Math.sin(a)*r);
      for(let k=0;k<5;k++) {
        a+=(rnd()-.5)*.30; r+=6+rnd()*12;
        g.lineTo(128+Math.cos(a)*r,128+Math.sin(a)*r);
      }
      g.stroke();
    }
    D.scorch = canvasTex(c);
  }
  // worn painted line (white, tinted by material colour)
  {
    const c = canvas(256, 64), g = c.getContext('2d');
    const rnd = makeRng(8);
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 64);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) {
      g.globalAlpha = 0.25 + rnd() * 0.6;
      const s = 1 + rnd() * 5;
      g.fillRect(rnd() * 256, rnd() * 64, s * (1 + rnd() * 3), s);
    }
    g.globalAlpha = 0.5;
    for (let i = 0; i < 30; i++) { g.beginPath(); g.ellipse(rnd() * 256, rnd() * 64, 6 + rnd() * 20, 3 + rnd() * 8, rnd() * 3, 0, 7); g.fill(); }
    D.line = canvasTex(c);
  }
  // hazard stripes
  {
    const c = canvas(256, 64), g = c.getContext('2d');
    const rnd = makeRng(9);
    g.fillStyle = '#e2b21c'; g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#16150f';
    for (let i = -2; i < 12; i++) { g.beginPath(); g.moveTo(i * 32, 64); g.lineTo(i * 32 + 16, 64); g.lineTo(i * 32 + 80, 0); g.lineTo(i * 32 + 64, 0); g.fill(); }
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 700; i++) { g.globalAlpha = 0.2 + rnd() * 0.6; const s = 1 + rnd() * 4; g.fillRect(rnd() * 256, rnd() * 64, s * 2, s); }
    D.hazard = canvasTex(c);
  }
  return D;
}

export function makeSpriteTextures() {
  const S = {};
  // soft round puff
  {
    const c = canvas(128, 128), g = c.getContext('2d');
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.4, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    S.puff = canvasTex(c);
  }
  // lumpy smoke puff
  {
    const c = canvas(128, 128), g = c.getContext('2d');
    const rnd = makeRng(21);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 6.283, d = rnd() * 26, r = 18 + rnd() * 24;
      const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(255,255,255,0.22)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    }
    S.smoke = canvasTex(c);
  }
  // glow
  {
    const c = canvas(64, 64), g = c.getContext('2d');
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.25, 'rgba(255,255,255,0.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    S.glow = canvasTex(c);
  }
  // muzzle flash: hot core with radial spikes
  {
    const c = canvas(128, 128), g = c.getContext('2d');
    const rnd = makeRng(33);
    g.translate(64, 64);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rnd() * 0.5, len = 30 + rnd() * 30, w = 5 + rnd() * 8;
      g.save(); g.rotate(a);
      const lg = g.createLinearGradient(0, 0, len, 0);
      lg.addColorStop(0, 'rgba(255,250,230,0.95)'); lg.addColorStop(1, 'rgba(255,170,60,0)');
      g.fillStyle = lg;
      g.beginPath(); g.moveTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w); g.fill();
      g.restore();
    }
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 26);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.5, 'rgba(255,225,160,0.8)'); rg.addColorStop(1, 'rgba(255,150,40,0)');
    g.fillStyle = rg; g.fillRect(-64, -64, 128, 128);
    S.flash = canvasTex(c);
  }
  return S;
}
