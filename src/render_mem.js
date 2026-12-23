// GPU memory estimate: every texture and render target reachable from the game object graph, in bytes.
// It is an estimate of what the driver holds (size x format x mip chain, plus multisample and depth
// buffers), not an accounting figure: WebGL gives no way to read the real allocation. Used by the
// ?debug overlay and by tools/ipad-probe.mjs to compare maps and presets.
import * as THREE from 'three';

const BPP = {
  [THREE.UnsignedByteType]: 1, [THREE.ByteType]: 1, [THREE.UnsignedShortType]: 2, [THREE.ShortType]: 2,
  [THREE.HalfFloatType]: 2, [THREE.FloatType]: 4, [THREE.UnsignedIntType]: 4, [THREE.IntType]: 4,
};
const CHANNELS = {
  [THREE.RedFormat]: 1, [THREE.RGFormat]: 2, [THREE.RGBFormat]: 3, [THREE.RGBAFormat]: 4,
  [THREE.AlphaFormat]: 1, [THREE.LuminanceFormat]: 1, [THREE.DepthFormat]: 1,
};
const MIP = 4 / 3;

function imageSize(img) {
  if (!img) return [0, 0, 1];
  if (Array.isArray(img)) { const [w, h] = imageSize(img[0]); return [w, h, img.length]; }
  if (img.width) return [img.width, img.height, 1];
  if (img.data && img.data.length) return [Math.sqrt(img.data.length / 4) | 0, Math.sqrt(img.data.length / 4) | 0, 1];
  return [0, 0, 1];
}

export function textureBytes(t) {
  const [w, h, faces = 1] = t.userData?.uploadedSize || imageSize(t.image);
  const depth = t.isData3DTexture ? (t.image && t.image.depth) || 1 : 1;
  const bpp = (BPP[t.type] ?? 1) * (CHANNELS[t.format] ?? 4);
  const mips = t.generateMipmaps && !t.isRenderTargetTexture && t.minFilter !== THREE.NearestFilter ? MIP : 1;
  return Math.round(w * h * depth * faces * bpp * mips);
}

export function targetBytes(rt) {
  const tex = rt.texture || {};
  const bpp = (BPP[tex.type] ?? 1) * (CHANNELS[tex.format] ?? 4);
  const count = rt.textures && rt.textures.length ? rt.textures.length : 1;
  const samples = rt.samples || 0;
  let bytes = rt.width * rt.height * bpp * count * (1 + samples);
  if (rt.depthBuffer) bytes += rt.width * rt.height * 4 * (1 + samples);
  return Math.round(bytes);
}

// Breadth-first walk of the object graph from `roots`, collecting textures and render targets.
export function collectGpuObjects(roots, maxNodes = 500000) {
  const seen = new Set(), textures = new Set(), targets = new Set(), queue = [];
  for (const r of roots) if (r && typeof r === 'object') queue.push(r);
  let n = 0;
  while (queue.length && n++ < maxNodes) {
    const o = queue.pop();
    if (!o || typeof o !== 'object' || seen.has(o)) continue;
    seen.add(o);
    if (o.isTexture) { textures.add(o); continue; }
    if (o.isWebGLRenderTarget) { targets.add(o); continue; } // its colour attachment is counted with it
    if (o.isMaterial || o.isBufferGeometry || o.isObject3D || o.isShaderMaterial) {
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (v && typeof v === 'object' && !seen.has(v)) queue.push(v);
      }
      if (o.uniforms) for (const k of Object.keys(o.uniforms)) { const v = o.uniforms[k] && o.uniforms[k].value; if (v && typeof v === 'object') queue.push(v); }
      continue;
    }
    if (Array.isArray(o)) { for (const v of o) if (v && typeof v === 'object') queue.push(v); continue; }
    for (const k of Object.keys(o)) {
      if (k === 'parent' || k === 'game' || k === 'domElement') continue;
      const v = o[k];
      if (v && typeof v === 'object' && !seen.has(v)) queue.push(v);
    }
  }
  return { textures: [...textures], targets: [...targets], nodes: n, truncated: n >= maxNodes };
}

const MB = (b) => +(b / 1048576).toFixed(1);

// Full report for a running game. groups: textures bucketed by what they are used for.
export function gpuMemory(game) {
  const { textures, targets, nodes, truncated } = collectGpuObjects([game.scene, game.vmScene, game.post, game.lighting, game.gi, game.weather, game.fx, game.M, game.MM, game.T, game.S, game.D, game.arsenal, game.bot, game.destruct, game.nades, game.proj, game.trails, game.gadgets, game.ballistics, game.squad]);
  const groups = { sky: 0, other: 0 };
  const counts = { sky: 0, other: 0 };
  let texBytes = 0;
  const ids = [];
  for (const t of textures) {
    if (t.isRenderTargetTexture) continue; // counted with its render target
    const b = textureBytes(t);
    texBytes += b;
    const g = t.image && !Array.isArray(t.image) && t.image.width >= 4096 ? 'sky' : 'other';
    groups[g] += b; counts[g]++;
    ids.push(t.uuid + ' ' + (t.image && t.image.width ? t.image.width + 'x' + t.image.height : '?') + ' ' + (t.isCanvasTexture ? 'canvas' : t.isDataTexture ? 'data' : t.isData3DTexture ? 'data3d' : 'image'));
  }
  let rtBytes = 0;
  const list = [];
  for (const rt of targets) {
    const b = targetBytes(rt);
    rtBytes += b;
    list.push({ w: rt.width, h: rt.height, type: rt.texture && rt.texture.type === THREE.HalfFloatType ? 'rgba16f' : 'rgba8', samples: rt.samples || 0, mb: MB(b) });
  }
  list.sort((a, b) => b.mb - a.mb);
  const info = game.renderer ? game.renderer.info : null;
  return {
    nodes, truncated,
    textures: { count: textures.length, mb: MB(texBytes), ids, groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, { count: counts[k], mb: MB(v) }])) },
    targets: { count: targets.length, mb: MB(rtBytes), list },
    totalMB: MB(texBytes + rtBytes),
    uploaded: info ? { textures: info.memory.textures, geometries: info.memory.geometries, programs: info.programs ? info.programs.length : 0 } : null,
  };
}
