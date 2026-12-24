// The seven-bit text the single-file page stores its embedded files in (src/dense_bytes.js, build.mjs pageFrom,
// src/asset_embed.js): exact round trips, nothing an HTML <script> element would change, and base64 left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { denseEncode, denseDecode } from '../src/dense_bytes.js';

const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed >>> 24; };
const asPageText = (s) => Buffer.from(s, 'utf8').toString('utf8'); // through the page's UTF-8 and back

test('round trip at every length from 0 to 40 and for a large random buffer', () => {
  const r = rng(7);
  for (let n = 0; n <= 40; n++) {
    const bytes = Uint8Array.from({ length: n }, r);
    assert.deepEqual(denseDecode(asPageText(denseEncode(bytes))), bytes, 'length ' + n);
  }
  const big = Uint8Array.from({ length: 200003 }, r);
  assert.deepEqual(denseDecode(asPageText(denseEncode(big))), big);
});

test('the groups a <script> element cannot hold (0, 13, 60) survive in every position, also as the last group', () => {
  const cases = [
    [0], [0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0], // runs of zero groups
    [13 << 1], [60 << 1], [0x1a, 0x34, 0x68, 0xd1, 0xa3, 0x46, 0x8d], // 13 repeated as 7-bit groups
    [0x78, 0xf1, 0xe3, 0xc7, 0x8f, 0x1e, 0x3c],                   // 60 repeated as 7-bit groups
    [255, 0, 255, 0, 13, 60, 0], [1, 2, 3, 4, 5, 6, 0x00], [9, 9, 9, 9, 9, 9, 13], [9, 9, 9, 9, 9, 9, 60],
  ];
  for (const c of cases) {
    const text = denseEncode(Uint8Array.from(c));
    assert.doesNotMatch(text, /[\0\r<]/, 'no NUL, CR or < in ' + JSON.stringify(c));
    assert.deepEqual([...denseDecode(asPageText(text))], c);
  }
});

test('the text never holds NUL, CR, "<" or a surrogate, and costs 8/7 of the bytes in UTF-8', () => {
  const r = rng(99), bytes = Uint8Array.from({ length: 70000 }, r);
  const text = denseEncode(bytes);
  assert.doesNotMatch(text, /[\0\r<\ud800-\udfff]/);
  assert.ok([...text].every((ch) => ch.charCodeAt(0) < 0x800), 'one or two UTF-8 bytes a character');
  const size = Buffer.byteLength(text, 'utf8');
  assert.ok(size <= Math.ceil(bytes.length * 8 / 7) + 8, size + ' bytes of text for ' + bytes.length);
  assert.ok(size < Buffer.from(bytes).toString('base64').length * 0.87, 'at least 13 % below base64');
});

test('base64 and damaged text are refused, so the reader can fall back', () => {
  assert.equal(denseDecode(Buffer.from('hello world, this is base64').toString('base64')), null);
  assert.equal(denseDecode(''), null);
  assert.equal(denseDecode('|abc'), null);
  assert.equal(denseDecode('x1|abc'), null);
  const text = denseEncode(Uint8Array.from({ length: 64 }, (_, i) => i * 3));
  assert.equal(denseDecode(text.slice(0, -3)), null, 'cut short');
  assert.equal(denseDecode(text + 'AAAA'), null, 'too long');
});
