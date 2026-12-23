// Real page-side and CDP memory measurement helpers for tools/perf-suite.mjs.
// residentMemory() is serialised via `'(' + residentMemory + ')()'` and evaluated inside the page,
// so it must stay completely self-contained (no imports or outer closures). Any metric that cannot
// be measured is reported as `null` and formatted as "n/a" — never a made-up placeholder.

const MIB = 1048576;

// Self-contained page-side memory snapshot (also callable directly in Node unit tests with stubs).
export function residentMemory(game = globalThis.__game, perf = globalThis.performance) {
  const mib = 1048576;
  const toMB = (b) => (typeof b === 'number' && Number.isFinite(b) && b >= 0 ? +(b / mib).toFixed(1) : null);
  const usedHeap = perf && perf.memory && typeof perf.memory.usedJSHeapSize === 'number' &&
    Number.isFinite(perf.memory.usedJSHeapSize) && perf.memory.usedJSHeapSize >= 0
    ? perf.memory.usedJSHeapSize : null;
  const jsHeapMB = toMB(usedHeap);

  const empty = {
    gpuTexBytes: null,
    texBytesEst: null,
    rtBytesEst: null,
    geoBytesEst: null,
    residentBytesEst: null,
    texMB: null,
    rtMB: null,
    geoMB: null,
    residentMB: null,
    jsHeapMB,
    textures: null,
    geometries: null,
    programs: null,
  };
  if (!game || typeof game !== 'object' || !game.renderer) return empty;

  const info = game.renderer.info || null;
  const memInfo = info && info.memory ? info.memory : null;
  const textures = memInfo && Number.isFinite(memInfo.textures) ? memInfo.textures : null;
  const geometries = memInfo && Number.isFinite(memInfo.geometries) ? memInfo.geometries : null;
  const programs = info && Array.isArray(info.programs) ? info.programs.length : null;

  const exposed = [game.gpuTexBytes, game.gpuMemoryBytes, memInfo && memInfo.bytes, game.post && game.post.gpuBytes]
    .find((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const gpuTexBytes = exposed !== undefined ? Math.round(exposed) : null;

  // three.js r170 type / format / filter constants (inlined because this function is serialised into the page)
  const bpcOf = (type) => (type === 1015 || type === 1013 || type === 1014 ? 4
    : type === 1016 || type === 1011 || type === 1012 ? 2 : 1);
  const chOf = (fmt) => (fmt === 1028 || fmt === 1021 || fmt === 1024 || fmt === 1026 || fmt === 1027 ? 1
    : fmt === 1030 ? 2 : fmt === 1022 ? 3 : 4);
  const bppOf = (t) => bpcOf(t && t.type) * chOf(t && t.format);

  const imgDims = (img) => {
    if (!img) return [0, 0, 1];
    if (Array.isArray(img)) {
      const first = imgDims(img[0]);
      return [first[0], first[1], img.length || 1];
    }
    const w = img.width || img.videoWidth || img.naturalWidth || 0;
    const h = img.height || img.videoHeight || img.naturalHeight || 0;
    if (w && h) return [w, h, 1];
    if (img.data && img.data.length) {
      const side = Math.sqrt(img.data.length / 4) | 0;
      return [side, side, 1];
    }
    return [0, 0, 1];
  };

  const roots = [
    game.scene, game.vmScene, game.post, game.lighting, game.gi, game.weather, game.fx,
    game.M, game.MM, game.T, game.S, game.D, game.arsenal, game.bot, game.destruct,
    game.nades, game.proj, game.trails, game.gadgets, game.ballistics, game.squad,
  ].filter((r) => r && typeof r === 'object');

  if (!roots.length) {
    return { ...empty, gpuTexBytes, textures, geometries, programs };
  }

  const seenObj = new Set();
  const seenTex = new Set();
  const seenRT = new Set();
  const seenGeo = new Set();
  const seenBuf = new Set();
  const queue = roots.slice();
  let texBytes = 0;
  let rtBytes = 0;
  let geoBytes = 0;
  let visited = 0;
  const MAX_NODES = 500000;

  const addTex = (t) => {
    if (!t || !t.isTexture || t.isRenderTargetTexture || seenTex.has(t)) return;
    seenTex.add(t);
    const up = t.userData && Array.isArray(t.userData.uploadedSize) ? t.userData.uploadedSize : null;
    const dims = up ? [up[0] || 0, up[1] || 0, up[2] || 1] : imgDims(t.image);
    const depth = t.isData3DTexture && t.image && t.image.depth ? t.image.depth : 1;
    const mips = t.generateMipmaps && t.minFilter !== 1003 ? 4 / 3 : 1;
    texBytes += Math.round(dims[0] * dims[1] * depth * dims[2] * bppOf(t) * mips);
  };

  const addRT = (rt) => {
    if (!rt || seenRT.has(rt)) return;
    seenRT.add(rt);
    const w = rt.width || 0;
    const h = rt.height || 0;
    if (!(w > 0 && h > 0)) return;
    const tex = rt.texture || {};
    const count = Array.isArray(rt.textures) && rt.textures.length ? rt.textures.length : 1;
    const mult = 1 + (rt.samples || 0);
    let bytes = w * h * bppOf(tex) * count * mult;
    if (rt.depthBuffer) bytes += w * h * 4 * mult;
    rtBytes += Math.round(bytes);
  };

  const addArray = (arr) => {
    if (!arr || typeof arr.byteLength !== 'number' || seenBuf.has(arr)) return;
    seenBuf.add(arr);
    geoBytes += arr.byteLength;
  };

  const addGeo = (g) => {
    if (!g || !g.isBufferGeometry || seenGeo.has(g)) return;
    seenGeo.add(g);
    if (g.attributes && typeof g.attributes === 'object') {
      for (const k of Object.keys(g.attributes)) {
        const a = g.attributes[k];
        if (a && a.array) addArray(a.array);
      }
    }
    if (g.index && g.index.array) addArray(g.index.array);
  };

  while (queue.length && visited++ < MAX_NODES) {
    const o = queue.pop();
    if (!o || typeof o !== 'object' || seenObj.has(o)) continue;
    if (ArrayBuffer.isView(o) || o instanceof ArrayBuffer) continue;
    if (typeof Node !== 'undefined' && o instanceof Node) continue;
    seenObj.add(o);
    if (o.isTexture) { addTex(o); continue; }
    if (o.isWebGLRenderTarget || o.isRenderTarget) { addRT(o); continue; }
    if (o.isBufferGeometry) { addGeo(o); continue; }
    if (Array.isArray(o)) {
      for (let i = 0; i < o.length; i++) {
        const v = o[i];
        if (v && typeof v === 'object' && !seenObj.has(v)) queue.push(v);
      }
      continue;
    }
    for (const k of Object.keys(o)) {
      if (k === 'parent' || k === 'game' || k === 'domElement' || k === 'renderer') continue;
      const v = o[k];
      if (v && typeof v === 'object' && !seenObj.has(v)) queue.push(v);
    }
    if (o.uniforms && typeof o.uniforms === 'object') {
      for (const k of Object.keys(o.uniforms)) {
        const u = o.uniforms[k];
        const v = u && u.value;
        if (v && typeof v === 'object' && !seenObj.has(v)) queue.push(v);
      }
    }
  }

  const texBytesEst = Math.round(texBytes);
  const rtBytesEst = Math.round(rtBytes);
  const geoBytesEst = Math.round(geoBytes);
  const residentBytesEst = texBytesEst + rtBytesEst + geoBytesEst;
  return {
    gpuTexBytes,
    texBytesEst,
    rtBytesEst,
    geoBytesEst,
    residentBytesEst,
    texMB: toMB(texBytesEst),
    rtMB: toMB(rtBytesEst),
    geoMB: toMB(geoBytesEst),
    residentMB: toMB(residentBytesEst),
    jsHeapMB,
    textures,
    geometries,
    programs,
  };
}

// Extract JS heap used size (MB) from a CDP Runtime.getHeapUsage response, or null when unmeasurable.
export function heapUsageMB(reply) {
  if (!reply || typeof reply !== 'object' || reply.error) return null;
  const used = reply.result && typeof reply.result === 'object' ? reply.result.usedSize : reply.usedSize;
  if (typeof used !== 'number' || !Number.isFinite(used) || used < 0) return null;
  return +(used / MIB).toFixed(1);
}

// Convert non-negative byte count to MB, or null when unmeasurable.
export function bytesToMB(bytes, digits = 1) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null;
  return +(bytes / MIB).toFixed(digits);
}

// Format a numeric memory measurement, printing "n/a" when null or non-finite.
export function formatMem(value, digits = 1) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'n/a';
}

// Format an integer resource count, printing "n/a" when null or non-finite.
export function formatCount(value) {
  return typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value)) : 'n/a';
}

// Measure JS heap (via CDP Runtime.getHeapUsage + optional forced GC) and resident GPU/renderer memory
// via the same CDP page helper tools/verify-lib.mjs exposes. Never fabricates values on error.
export async function measureMemory(page, { collectGarbage = true } = {}) {
  let heapMB = null;
  let heapAfterGcMB = null;
  try {
    heapMB = heapUsageMB(await page.send('Runtime.getHeapUsage'));
  } catch { /* CDP heap unavailable */ }
  if (collectGarbage) {
    try {
      await page.send('HeapProfiler.collectGarbage');
      heapAfterGcMB = heapUsageMB(await page.send('Runtime.getHeapUsage'));
    } catch { /* GC or post-GC heap unavailable */ }
  }
  let res = null;
  try {
    res = await page.ev('(' + residentMemory + ')()');
  } catch { /* page snapshot unavailable */ }
  const fallback = {
    gpuTexBytes: null,
    texBytesEst: null,
    rtBytesEst: null,
    geoBytesEst: null,
    residentBytesEst: null,
    texMB: null,
    rtMB: null,
    geoMB: null,
    residentMB: null,
    jsHeapMB: null,
    textures: null,
    geometries: null,
    programs: null,
  };
  return { heapMB, heapAfterGcMB, ...fallback, ...(res && typeof res === 'object' ? res : {}) };
}
