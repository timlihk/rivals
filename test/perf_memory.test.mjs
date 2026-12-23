// Pure unit tests for tools/perf-memory.mjs (residentMemory page walker, CDP heap extraction,
// null/"n/a" formatting, and measureMemory degradation when a probe is unavailable).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  residentMemory,
  heapUsageMB,
  bytesToMB,
  formatMem,
  formatCount,
  measureMemory,
} from '../tools/perf-memory.mjs';

test('residentMemory returns nulls (never placeholders) when game or renderer is missing', () => {
  const m = residentMemory(null, {});
  assert.equal(m.gpuTexBytes, null);
  assert.equal(m.texBytesEst, null);
  assert.equal(m.rtBytesEst, null);
  assert.equal(m.geoBytesEst, null);
  assert.equal(m.residentBytesEst, null);
  assert.equal(m.texMB, null);
  assert.equal(m.rtMB, null);
  assert.equal(m.geoMB, null);
  assert.equal(m.residentMB, null);
  assert.equal(m.jsHeapMB, null);
  assert.equal(m.textures, null);
  assert.equal(m.geometries, null);
  assert.equal(m.programs, null);
});

test('residentMemory is self-contained when serialised into a page evaluate expression', () => {
  const prevGame = globalThis.__game;
  const prevPerf = globalThis.performance;
  try {
    const tex = {
      isTexture: true,
      image: { width: 512, height: 512 },
      type: 1009, // UnsignedByteType
      format: 1023, // RGBAFormat
      generateMipmaps: false,
    };
    const rt = {
      isWebGLRenderTarget: true,
      width: 1024,
      height: 512,
      texture: { isTexture: true, isRenderTargetTexture: true, type: 1016, format: 1023 }, // HalfFloat RGBA (8 B/px)
      depthBuffer: true,
      samples: 0,
    };
    const pos = new Float32Array(300); // 1200 bytes
    const idx = new Uint16Array(100);  // 200 bytes
    const geo = {
      isBufferGeometry: true,
      attributes: { position: { array: pos } },
      index: { array: idx },
    };
    const mesh = { isObject3D: true, geometry: geo, material: { isMaterial: true, map: tex }, children: [] };
    globalThis.__game = {
      scene: { isObject3D: true, children: [mesh, mesh] }, // duplicate ref must not double-count
      vmScene: null,
      post: { composer: { renderTarget1: rt } },
      renderer: { info: { memory: { textures: 7, geometries: 11 }, programs: [{}, {}, {}] } },
    };
    // Run the exact serialisation pattern tools/perf-suite.mjs uses in CDP Runtime.evaluate
    const fn = new Function('return (' + residentMemory + ')()');
    const out = fn();
    assert.equal(out.textures, 7);
    assert.equal(out.geometries, 11);
    assert.equal(out.programs, 3);
    assert.equal(out.gpuTexBytes, null);
    assert.equal(out.texBytesEst, 512 * 512 * 4);
    // rt: 1024*512*8 (colour) + 1024*512*4 (depth) = 6,291,456
    assert.equal(out.rtBytesEst, 1024 * 512 * (8 + 4));
    assert.equal(out.geoBytesEst, 1200 + 200);
    assert.equal(out.residentBytesEst, out.texBytesEst + out.rtBytesEst + out.geoBytesEst);
  } finally {
    if (prevGame === undefined) delete globalThis.__game; else globalThis.__game = prevGame;
    if (prevPerf !== globalThis.performance) globalThis.performance = prevPerf;
  }
});

test('residentMemory accounts for mipmaps, cubemap faces, MSAA render targets, exposed counter, and jsHeapMB', () => {
  const cubeTex = {
    isTexture: true,
    image: Array.from({ length: 6 }, () => ({ width: 256, height: 256 })),
    type: 1009,
    format: 1023,
    generateMipmaps: true,
    minFilter: 1008, // LinearMipmapLinearFilter
  };
  const msaaRt = {
    isWebGLRenderTarget: true,
    width: 640,
    height: 360,
    texture: { isTexture: true, isRenderTargetTexture: true, type: 1009, format: 1023 },
    depthBuffer: true,
    samples: 4,
  };
  const game = {
    gpuTexBytes: 4194304,
    scene: { isObject3D: true, environment: cubeTex, children: [] },
    post: { target: msaaRt },
    renderer: { info: { memory: { textures: 2, geometries: 1 }, programs: [{}] } },
  };
  const perf = { memory: { usedJSHeapSize: 52 * 1048576 } };
  const out = residentMemory(game, perf);
  assert.equal(out.gpuTexBytes, 4194304);
  assert.equal(out.texBytesEst, Math.round(256 * 256 * 6 * 4 * (4 / 3)));
  // MSAA 4x: (1 + 4) * (4 colour + 4 depth) = 40 B/px
  assert.equal(out.rtBytesEst, 640 * 360 * (4 + 4) * (1 + 4));
  assert.equal(out.jsHeapMB, 52);
});

test('heapUsageMB, bytesToMB, formatMem and formatCount report null and "n/a" when unmeasurable', () => {
  assert.equal(heapUsageMB({ result: { usedSize: 31457280 } }), 30);
  assert.equal(heapUsageMB({ usedSize: 15728640 }), 15);
  assert.equal(heapUsageMB({ error: { message: 'unsupported' } }), null);
  assert.equal(heapUsageMB({ result: { usedSize: NaN } }), null);
  assert.equal(heapUsageMB({ result: { usedSize: -1 } }), null);
  assert.equal(heapUsageMB(null), null);

  assert.equal(bytesToMB(1048576 * 12.5, 1), 12.5);
  assert.equal(bytesToMB(null), null);
  assert.equal(bytesToMB(-10), null);

  assert.equal(formatMem(12.34, 1), '12.3');
  assert.equal(formatMem(0, 1), '0.0');
  assert.equal(formatMem(null, 1), 'n/a');
  assert.equal(formatMem(undefined, 1), 'n/a');
  assert.equal(formatMem(NaN, 1), 'n/a');
  assert.equal(formatMem(Infinity, 1), 'n/a');

  assert.equal(formatCount(42), '42');
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(null), 'n/a');
  assert.equal(formatCount(undefined), 'n/a');
});

test('measureMemory reads CDP heap before/after GC plus page residentMemory, degrading to null on error', async () => {
  const calls = [];
  let heapCalls = 0;
  const page = {
    async send(method) {
      calls.push(method);
      if (method === 'Runtime.getHeapUsage') {
        heapCalls++;
        return { result: { usedSize: (heapCalls === 1 ? 80 : 50) * 1048576 } };
      }
      return { result: {} };
    },
    async ev() {
      return { gpuTexBytes: null, texBytesEst: 10485760, rtBytesEst: 4194304, geoBytesEst: 2097152, textures: 20, geometries: 15, programs: 9 };
    },
  };
  const m = await measureMemory(page);
  assert.deepEqual(calls, ['Runtime.getHeapUsage', 'HeapProfiler.collectGarbage', 'Runtime.getHeapUsage']);
  assert.equal(m.heapMB, 80);
  assert.equal(m.heapAfterGcMB, 50);
  assert.equal(m.texBytesEst, 10485760);
  assert.equal(m.rtBytesEst, 4194304);
  assert.equal(m.geoBytesEst, 2097152);
  assert.equal(m.textures, 20);

  // When CDP heap / GC or page eval fails, every unmeasurable field is null (never throws placeholders)
  const broken = {
    async send() { throw new Error('CDP closed'); },
    async ev() { throw new Error('eval failed'); },
  };
  const m2 = await measureMemory(broken);
  assert.equal(m2.heapMB, null);
  assert.equal(m2.heapAfterGcMB, null);
  assert.equal(m2.textures, null);
  assert.equal(m2.texBytesEst, null);
  assert.equal(formatMem(m2.heapMB, 1), 'n/a');
  assert.equal(formatCount(m2.textures), 'n/a');
});
