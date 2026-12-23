// Surface-albedo voxeliser for the multi-bounce GI bake (src/gi_bake.js).
// Splatting runs once at map load: samples each world mesh's material, texture mean, and vertex/packed
// colours into an RGBA8 buffer matching the occupancy grid (rgb = surface albedo, a = occupancy 0/255).
import * as THREE from 'three';

const ALBEDO_CFG = {
  minA: 0.04,
  maxA: 0.90,
  metalKill: 0.35,
  maxSmallTris: 14000,
  maxSubdiv: 10,
  dilatePasses: 1,
};

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const SRGB_LUT = Float32Array.from({ length: 256 }, (_, u) => {
  const s = u / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
});

export function srgbToLin(u) {
  return SRGB_LUT[Math.round(clamp(u, 0, 255))];
}

export function linToU8(x) {
  return Math.round(clamp(x, 0, 1) * 255);
}

export function boostChroma(r, g, b, chroma = 1.25, minA = ALBEDO_CFG.minA, maxA = ALBEDO_CFG.maxA) {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Gently lift midtone reflectance so dark saturated paints (e.g. red/blue containers) still carry bounce colour.
  const lift = y > 1e-4 ? Math.pow(y, 0.86) / y : 1;
  const lr = r * lift, lg = g * lift, lb = b * lift, ly = y * lift;
  return [
    clamp(ly + (lr - ly) * chroma, minA, maxA),
    clamp(ly + (lg - ly) * chroma, minA, maxA),
    clamp(ly + (lb - ly) * chroma, minA, maxA),
  ];
}

// Streaming sample average in rgba; alpha stores sample count (0..254) prior to packing.
export function splatSample(rgba, nx, ny, nz, i, k, j, r8, g8, b8) {
  if (i < 0 || k < 0 || j < 0 || i >= nx || k >= ny || j >= nz) return;
  const idx = ((j * ny + k) * nx + i) * 4;
  const n = rgba[idx + 3];
  if (n === 0) {
    rgba[idx] = r8;
    rgba[idx + 1] = g8;
    rgba[idx + 2] = b8;
    rgba[idx + 3] = 1;
  } else {
    const nn = n < 254 ? n + 1 : 254;
    const inv = 1 / (n + 1);
    rgba[idx] = Math.round((rgba[idx] * n + r8) * inv);
    rgba[idx + 1] = Math.round((rgba[idx + 1] * n + g8) * inv);
    rgba[idx + 2] = Math.round((rgba[idx + 2] * n + b8) * inv);
    rgba[idx + 3] = nn;
  }
}

// Propagates painted surface colours into adjacent unpainted solid voxels, fills remaining solid
// voxels with fallbackRGB, and overwrites alpha with the binary occupancy mask.
export function dilateAndPack(rgba, occ, nx, ny, nz, fallbackRGB) {
  const total = nx * ny * nz;
  const fb0 = linToU8(fallbackRGB[0]), fb1 = linToU8(fallbackRGB[1]), fb2 = linToU8(fallbackRGB[2]);
  const copy = new Uint8Array(total * 4);
  for (let pass = 0; pass < ALBEDO_CFG.dilatePasses; pass++) {
    copy.set(rgba);
    for (let j = 0; j < nz; j++) {
      for (let k = 0; k < ny; k++) {
        const row = (j * ny + k) * nx;
        for (let i = 0; i < nx; i++) {
          const idx = row + i, p = idx * 4;
          if (occ[idx] < 128 || copy[p + 3] > 0) continue;
          let sr = 0, sg = 0, sb = 0, cnt = 0;
          if (i > 0 && copy[p - 4 + 3] > 0) { sr += copy[p - 4]; sg += copy[p - 3]; sb += copy[p - 2]; cnt++; }
          if (i + 1 < nx && copy[p + 4 + 3] > 0) { sr += copy[p + 4]; sg += copy[p + 5]; sb += copy[p + 6]; cnt++; }
          const dy = nx * 4, dz = nx * ny * 4;
          if (k > 0 && copy[p - dy + 3] > 0) { sr += copy[p - dy]; sg += copy[p - dy + 1]; sb += copy[p - dy + 2]; cnt++; }
          if (k + 1 < ny && copy[p + dy + 3] > 0) { sr += copy[p + dy]; sg += copy[p + dy + 1]; sb += copy[p + dy + 2]; cnt++; }
          if (j > 0 && copy[p - dz + 3] > 0) { sr += copy[p - dz]; sg += copy[p - dz + 1]; sb += copy[p - dz + 2]; cnt++; }
          if (j + 1 < nz && copy[p + dz + 3] > 0) { sr += copy[p + dz]; sg += copy[p + dz + 1]; sb += copy[p + dz + 2]; cnt++; }
          if (cnt > 0) {
            rgba[p] = Math.round(sr / cnt);
            rgba[p + 1] = Math.round(sg / cnt);
            rgba[p + 2] = Math.round(sb / cnt);
            rgba[p + 3] = 1;
          }
        }
      }
    }
  }
  for (let idx = 0; idx < total; idx++) {
    const p = idx * 4;
    if (rgba[p + 3] === 0) {
      rgba[p] = fb0; rgba[p + 1] = fb1; rgba[p + 2] = fb2;
    }
    rgba[p + 3] = occ[idx];
  }
  return rgba;
}

// Decode Nam Wai packed 15-bit sRGB colour (src/namwai_pack.js nwCol).
export function decodePacked555(c) {
  const q = Math.floor(c + 0.5);
  const r = Math.pow(Math.floor(q / 1024) / 31, 2.2);
  const g = Math.pow((Math.floor(q / 32) % 32) / 31, 2.2);
  const b = Math.pow((q % 32) / 31, 2.2);
  return [r, g, b];
}

let _ctx = null;
function sampleCtx() {
  if (_ctx || typeof document === 'undefined') return _ctx;
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  _ctx = c.getContext('2d', { willReadFrequently: true });
  return _ctx;
}

const _texMean = new WeakMap();
function sampleTexMean(tex, isSrgb) {
  if (!tex || !tex.image) return null;
  let rec = _texMean.get(tex);
  if (rec) return rec;
  const img = tex.image;
  let r = 1, g = 1, b = 1;
  if (img.data && img.width && img.height) {
    const d = img.data, n = img.width * img.height, stride = Math.max(1, Math.floor(n / 64));
    const ch = Math.max(3, Math.floor(d.length / n));
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let i = 0; i < n; i += stride) {
      const p = i * ch;
      if (isSrgb) { sr += srgbToLin(d[p]); sg += srgbToLin(d[p + 1]); sb += srgbToLin(d[p + 2]); }
      else { sr += d[p] / 255; sg += d[p + 1] / 255; sb += d[p + 2] / 255; }
      cnt++;
    }
    if (cnt > 0) { r = sr / cnt; g = sg / cnt; b = sb / cnt; }
  } else {
    const ctx = sampleCtx();
    if (ctx) {
      try {
        ctx.clearRect(0, 0, 8, 8);
        ctx.drawImage(img, 0, 0, 8, 8);
        const d = ctx.getImageData(0, 0, 8, 8).data;
        let sr = 0, sg = 0, sb = 0;
        for (let i = 0; i < 64; i++) {
          const p = i * 4;
          if (isSrgb) { sr += srgbToLin(d[p]); sg += srgbToLin(d[p + 1]); sb += srgbToLin(d[p + 2]); }
          else { sr += d[p] / 255; sg += d[p + 1] / 255; sb += d[p + 2] / 255; }
        }
        r = sr / 64; g = sg / 64; b = sb / 64;
      } catch { /* tainted/unready image falls back to white */ }
    }
  }
  rec = [r, g, b];
  _texMean.set(tex, rec);
  return rec;
}

function materialAlbedo(mat, cache) {
  let rec = cache.get(mat);
  if (rec) return rec;
  // a material whose shader draws its own colour names the albedo it shows (linear RGB): its base colour and
  // map are then only inputs to that shader and say nothing about the light it bounces
  const own = mat.userData?.giAlbedo;
  if (own) { rec = [own[0], own[1], own[2]]; cache.set(mat, rec); return rec; }
  let r = mat.color ? mat.color.r : 0.5;
  let g = mat.color ? mat.color.g : 0.5;
  let b = mat.color ? mat.color.b : 0.5;
  if (mat.map) {
    const tm = sampleTexMean(mat.map, mat.map.colorSpace === THREE.SRGBColorSpace);
    if (tm) { r *= tm[0]; g *= tm[1]; b *= tm[2]; }
  }
  let metal = mat.metalness ?? 0;
  if (mat.metalnessMap) {
    const om = sampleTexMean(mat.metalnessMap, false);
    if (om) metal *= om[2];
  }
  const diffK = 1 - ALBEDO_CFG.metalKill * clamp(metal, 0, 1);
  rec = [r * diffK, g * diffK, b * diffK];
  cache.set(mat, rec);
  return rec;
}

const _box = new THREE.Box3(), _v0 = new THREE.Vector3(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _inst = new THREE.Matrix4(), _ic = new THREE.Color();

export function buildAlbedoVolume(vg, root, fallbackRGB, chroma = 1.15) {
  const { x0, y0, z0, nx, ny, nz, cell } = vg;
  const rgba = new Uint8Array(nx * ny * nz * 4);
  if (!root) return dilateAndPack(rgba, vg.occ, nx, ny, nz, fallbackRGB);
  const invCell = 1 / cell;
  const x1 = x0 + nx * cell, y1 = y0 + ny * cell, z1 = z0 + nz * cell;
  const gBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  const matCache = new WeakMap();
  const splatU8 = (wx, wy, wz, r8, g8, b8) => {
    const i = Math.floor((wx - x0) * invCell), k = Math.floor((wy - y0) * invCell), j = Math.floor((wz - z0) * invCell);
    splatSample(rgba, nx, ny, nz, i, k, j, r8, g8, b8);
    if (Math.abs(wy) < cell * 0.6 && k > 0) splatSample(rgba, nx, ny, nz, i, k - 1, j, r8, g8, b8);
  };

  root.updateMatrixWorld?.(true);
  root.traverse((o) => {
    if (!o.visible || !o.isMesh || !o.geometry || !o.material) return;
    if (o.userData.noAO || o.userData.noAOMesh || o.userData.waterSurface) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const geo = o.geometry;
    const pos = geo.attributes?.position;
    if (!pos || pos.count < 3) return;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!o.isInstancedMesh && geo.boundingBox) {
      _box.copy(geo.boundingBox).applyMatrix4(o.matrixWorld);
      if (!_box.intersectsBox(gBox)) return;
    }
    const idx = geo.index;
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    if (triCount <= 0) return;
    const colAttr = geo.attributes.color;
    const uvAttr = geo.attributes.uv;
    const groups = geo.groups && geo.groups.length && mats.length > 1 ? geo.groups : null;
    const singleMat = !groups ? mats[0] : null;
    if (singleMat) {
      if (singleMat.userData?.noAO || singleMat.userData?.waterSurface) return;
      if ((singleMat.transparent && singleMat.opacity < 0.5) || singleMat.blending !== THREE.NormalBlending) return;
    }
    const singlePk = !!(singleMat && uvAttr && singleMat.name && singleMat.name.startsWith('Nam Wai pk'));
    const singleVCol = !!(singleMat && singleMat.vertexColors && colAttr);
    const singleBase = singleMat && !singlePk ? materialAlbedo(singleMat, matCache) : null;
    let constR8 = 0, constG8 = 0, constB8 = 0, hasConstColor = false;
    if (singleBase && !singleVCol && (!o.isInstancedMesh || !o.instanceColor)) {
      const [cr, cg, cb] = boostChroma(singleBase[0], singleBase[1], singleBase[2], chroma);
      constR8 = linToU8(cr); constG8 = linToU8(cg); constB8 = linToU8(cb);
      hasConstColor = true;
    }
    const stride = triCount > ALBEDO_CFG.maxSmallTris ? Math.ceil(triCount / ALBEDO_CFG.maxSmallTris) : 1;
    const instances = o.isInstancedMesh ? o.count : 1;

    for (let inst = 0; inst < instances; inst++) {
      let matWorld = o.matrixWorld;
      let instR = 1, instG = 1, instB = 1;
      if (o.isInstancedMesh) {
        o.getMatrixAt(inst, _inst);
        _m4.multiplyMatrices(o.matrixWorld, _inst);
        matWorld = _m4;
        if (o.instanceColor) { o.getColorAt(inst, _ic); instR = _ic.r; instG = _ic.g; instB = _ic.b; }
      }
      const isId = matWorld.elements[0] === 1 && matWorld.elements[5] === 1 && matWorld.elements[10] === 1
        && matWorld.elements[12] === 0 && matWorld.elements[13] === 0 && matWorld.elements[14] === 0
        && matWorld.elements[1] === 0 && matWorld.elements[2] === 0 && matWorld.elements[4] === 0;

      for (let t = 0; t < triCount; t++) {
        let mat = singleMat;
        if (groups) {
          const iStart = t * 3;
          mat = mats[0];
          for (let g = 0; g < groups.length; g++) {
            const gr = groups[g];
            if (iStart >= gr.start && iStart < gr.start + gr.count) { mat = mats[gr.materialIndex] || mats[0]; break; }
          }
          if (!mat || mat.userData?.noAO || mat.userData?.waterSurface) continue;
          if ((mat.transparent && mat.opacity < 0.5) || mat.blending !== THREE.NormalBlending) continue;
        }

        const a = idx ? idx.getX(t * 3) : t * 3;
        const b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        _v0.fromBufferAttribute(pos, a);
        _v1.fromBufferAttribute(pos, b);
        _v2.fromBufferAttribute(pos, c);
        if (!isId) { _v0.applyMatrix4(matWorld); _v1.applyMatrix4(matWorld); _v2.applyMatrix4(matWorld); }

        const minX = Math.min(_v0.x, _v1.x, _v2.x), maxX = Math.max(_v0.x, _v1.x, _v2.x);
        const minY = Math.min(_v0.y, _v1.y, _v2.y), maxY = Math.max(_v0.y, _v1.y, _v2.y);
        const minZ = Math.min(_v0.z, _v1.z, _v2.z), maxZ = Math.max(_v0.z, _v1.z, _v2.z);
        if (maxX < x0 || minX >= x1 || maxY < y0 || minY >= y1 || maxZ < z0 || minZ >= z1) continue;

        const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
        if (stride > 1 && span <= cell && (t % stride) !== 0) continue;

        let r8, g8, b8;
        if (hasConstColor) {
          r8 = constR8; g8 = constG8; b8 = constB8;
        } else {
          let mr, mg, mb;
          const isPk = groups ? (uvAttr && mat.name && mat.name.startsWith('Nam Wai pk')) : singlePk;
          if (isPk) {
            const pk = decodePacked555(uvAttr.getX(a));
            mr = pk[0]; mg = pk[1]; mb = pk[2];
          } else {
            const base = singleBase || materialAlbedo(mat, matCache);
            mr = base[0]; mg = base[1]; mb = base[2];
          }
          mr *= instR; mg *= instG; mb *= instB;
          if (mat.vertexColors && colAttr) {
            mr *= (colAttr.getX(a) + colAttr.getX(b) + colAttr.getX(c)) / 3;
            mg *= (colAttr.getY(a) + colAttr.getY(b) + colAttr.getY(c)) / 3;
            mb *= (colAttr.getZ(a) + colAttr.getZ(b) + colAttr.getZ(c)) / 3;
          }
          const [cr, cg, cb] = boostChroma(mr, mg, mb, chroma);
          r8 = linToU8(cr); g8 = linToU8(cg); b8 = linToU8(cb);
        }

        if (span <= cell) {
          splatU8((_v0.x + _v1.x + _v2.x) / 3, (_v0.y + _v1.y + _v2.y) / 3, (_v0.z + _v1.z + _v2.z) / 3, r8, g8, b8);
        } else {
          const steps = Math.min(ALBEDO_CFG.maxSubdiv, Math.max(2, Math.ceil(span / (cell * 0.75))));
          for (let su = 0; su < steps; su++) {
            for (let sv = 0; sv < steps - su; sv++) {
              const u = (su + 0.33) / steps, v = (sv + 0.33) / steps, w = 1 - u - v;
              if (w < 0) continue;
              splatU8(
                _v0.x * w + _v1.x * u + _v2.x * v,
                _v0.y * w + _v1.y * u + _v2.y * v,
                _v0.z * w + _v1.z * u + _v2.z * v,
                r8, g8, b8
              );
            }
          }
        }
      }
    }
  });
  return dilateAndPack(rgba, vg.occ, nx, ny, nz, fallbackRGB);
}
