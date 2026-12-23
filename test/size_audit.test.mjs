import assert from 'node:assert/strict';
import test from 'node:test';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import {
  base64Overhead, classifyInput, compressPair, proportional, sortByBytes,
} from '../tools/size-lib.mjs';

test('classifyInput groups embedded asset kinds', () => {
  assert.equal(classifyInput('/repo/assets/tex/floor_col.webp'), 'texture');
  assert.equal(classifyInput('assets/tex/floor_col.webp'), 'texture');
  assert.equal(classifyInput('assets/sky/pier.webp'), 'sky');
  assert.equal(classifyInput('/repo/assets/sky/pier.webp'), 'sky');
  assert.equal(classifyInput('/repo/assets/soldier.glb'), 'model');
  assert.equal(classifyInput('/repo/src/audio_samples_data.js'), 'audio');
  assert.equal(classifyInput('/repo/src/main.js'), 'javascript');
  assert.equal(classifyInput('/repo/src/shaders/water.glsl'), 'shader');
  assert.equal(classifyInput('/repo/assets/ui/ui.woff2'), 'font');
});

test('base64 overhead is the bundle growth over the raw file', () => {
  const row = base64Overhead(3, 8);
  assert.equal(row.base64Bytes, 4);
  assert.equal(row.expansion, 5);
  assert.equal(base64Overhead(0, 0).expansion, 0);
});

test('compressPair matches zlib and proportional shares sum near the total', () => {
  const buf = Buffer.from('weight-audit-'.repeat(200));
  const pair = compressPair(buf);
  assert.equal(pair.identity, buf.length);
  assert.equal(pair.gzip, gzipSync(buf, { level: 9 }).length);
  assert.ok(pair.brotli > 0 && pair.brotli < buf.length);
  assert.ok(brotliCompressSync(buf).length > 0);
  const parts = proportional([
    { name: 'a', bytes: 75 },
    { name: 'b', bytes: 25 },
  ], { gzip: 100, brotli: 80 });
  assert.equal(parts[0].transferGzip, 75);
  assert.equal(parts[1].transferBrotli, 20);
  assert.deepEqual(sortByBytes(parts).map((p) => p.name), ['a', 'b']);
});
