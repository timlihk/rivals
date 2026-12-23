import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  flagTexture, gpuBytesASTC, gpuBytesRGBA8, parseWebp, roleOf, texelsPerScreenPixel,
} from '../tools/texture-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('RGBA8 mip chain is 4/3 and ASTC 4x4 is one byte per pixel before mips', () => {
  assert.equal(gpuBytesRGBA8(1024, 1024, false), 1024 * 1024 * 4);
  assert.equal(gpuBytesRGBA8(1024, 1024, true), Math.round(1024 * 1024 * 4 * 4 / 3));
  assert.equal(gpuBytesASTC(1024, 1024, 4, false), 1024 * 1024);
  assert.ok(gpuBytesASTC(1024, 1024, 6, true) < gpuBytesASTC(1024, 1024, 4, true));
});

test('a 1024 texture on a 2 m tile is about one texel per tablet pixel at 2 m', () => {
  const density = texelsPerScreenPixel(1024, 2, 1640, 2, 80);
  assert.ok(density > 0.7 && density < 1.2, String(density));
});

test('parseWebp reads a real asset header', () => {
  const buf = fs.readFileSync(path.join(root, 'assets/tex/floor_col.webp'));
  const info = parseWebp(buf);
  assert.ok(info);
  assert.equal(info.width, 1024);
  assert.equal(info.height, 1024);
  assert.equal(typeof info.alpha, 'boolean');
});

test('normal maps above 512 are half-res candidates', () => {
  const row = flagTexture({
    width: 1024, height: 1024, role: roleOf('floor_nor.webp'), tileM: 3, duplicateOf: null,
  });
  assert.ok(row.flags.includes('half-normal'));
  assert.equal(roleOf('rock_col.webp'), 'albedo');
});

test('VP8X alpha bit is bit 2', () => {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8);
  buf.write('VP8X', 12);
  buf.writeUInt32LE(10, 16);
  buf[20] = 0x04;
  buf[24] = 255;
  buf[27] = 255;
  const info = parseWebp(buf);
  assert.equal(info.alpha, true);
  assert.equal(info.width, 256);
  assert.equal(info.height, 256);
});
