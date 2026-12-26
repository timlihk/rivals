import test from 'node:test';
import assert from 'node:assert/strict';
import { SPAWN_LIT, blackShare, verdict, PAGE_SHARE } from '../tools/real/spawn_lit.mjs';

const px = (list) => new Uint8Array(list.flatMap(([r, g, b]) => [r, g, b, 255]));

test('spawn-lit: the share of near-black pixels is counted on the displayed luma', () => {
  assert.equal(blackShare(px([[0, 0, 0], [255, 255, 255], [5, 5, 5], [40, 40, 40]]), 12, 1), 0.5);
  assert.equal(blackShare(px([[11, 11, 11]]), 12, 1), 1);
  assert.equal(blackShare(px([[12, 12, 12]]), 12, 1), 0, 'the limit itself is not black');
  assert.equal(blackShare(px([[0, 0, 160]]), 12, 1), 1, 'a dim blue alone is still dark: luma, not the brightest channel');
  assert.equal(blackShare(px([[0, 20, 0]]), 12, 1), 0);
  assert.equal(blackShare(px([[0, 0, 0], [255, 255, 255], [255, 255, 255], [255, 255, 255], [0, 0, 0]]), 12, 4), 1, 'stride reads every fourth pixel');
  assert.equal(blackShare(new Uint8Array(0)), 1, 'no picture is a failed picture');
});

test('spawn-lit: one dark spawn fails the run and is named; an empty run does not pass', () => {
  const rows = [{ map: 'pier', spawn: 'A0', share: 0.02 }, { map: 'oceanpark', spawn: 'A0', share: 0.8 }, { map: 'oceanpark', spawn: 'B0', share: 0.01 }];
  const v = verdict(rows);
  assert.equal(v.ok, false);
  assert.deepEqual(v.failed.map((f) => f.map + f.spawn), ['oceanparkA0']);
  assert.deepEqual(v.worst.oceanpark, { spawn: 'A0', share: 0.8 });
  assert.equal(verdict(rows.filter((r) => r.map === 'pier')).ok, true);
  assert.equal(verdict([]).ok, false);
  assert.deepEqual(verdict([{ map: 'x', spawn: 'A0', share: 0.1, mean: 31 }, { map: 'x', spawn: 'B0', share: 0.1, mean: 90 }, { map: 'y', spawn: 'A0', share: 0.9, mean: 10 }]).dim.map((d) => d.map + d.spawn), ['xA0'], 'dim is a note on a passing spawn');
  assert.equal(verdict([{ map: 'x', spawn: 'A0', share: NaN }]).ok, false, 'an unreadable picture fails');
  assert.ok(SPAWN_LIT.max > 0.2 && SPAWN_LIT.max < 0.6 && SPAWN_LIT.black === 12);
});

test('spawn-lit: the page reading mirrors the counted share', () => {
  const src = PAGE_SHARE(12, 4);
  assert.match(src, /readPixels\(0, 0, w, h, gl\.RGBA, gl\.UNSIGNED_BYTE, px\)/);
  assert.match(src, /0\.2126 \* px\[i\] \+ 0\.7152 \* px\[i \+ 1\] \+ 0\.0722 \* px\[i \+ 2\]/);
  assert.ok(src.includes('i += 16') && src.includes('y < 12'));
});
