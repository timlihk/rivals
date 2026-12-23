// The packed integer tables of the built page (src/packed_ints.js, build.mjs packModule) decode to exactly
// the arrays of the generated map data modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { packInts, unpackInts } from '../src/packed_ints.js';
import { packModule } from '../build.mjs';

test('packInts / unpackInts round-trip flat tables and rows at every stride', () => {
  const flat = [0, 1, -1, 43, 44, -44, 1935, 1936, 85184, -85185, 2 ** 29, -(2 ** 29), 7, 7, 7];
  const rows = [[], [5], [1, 2, 3, 4, 5, 6, 7], [-3000, 4158, -1312, -4230, -1259, -4326], [0, 0, 0]];
  for (const stride of [0, 1, 2, 3, 4]) {
    assert.deepEqual(unpackInts(packInts(flat, stride, false), stride, false), flat);
    assert.deepEqual(unpackInts(packInts(rows, stride, true), stride, true), rows);
  }
});

for (const file of ['hk_central/central_data.js', 'hk_namwai/namwai_data.js']) {
  test('packed ' + file + ' evaluates to the same exports', async () => {
    const mod = await import('../assets/maps/' + file);
    const src = packModule(mod).replace(/^import[^\n]*\n/, '').replace(/export const /g, 'out.');
    const out = {};
    new Function('U', 'out', src)(unpackInts, out);
    assert.deepEqual(Object.keys(out), Object.keys(mod));
    for (const k of Object.keys(mod)) assert.deepEqual(out[k], mod[k], k);
    assert.ok(/ U\("/.test(src), 'at least one table is packed');
  });
}
