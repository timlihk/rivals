// Hillside School's text patches of Central's cladding shader (src/school_glass.js) must find their anchors in
// the source as written and in the form the build ships (build.mjs lean-shaders, the "tight" rule for hk_*).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { patchCladding, SC_GLASS_PATCHES, rx } from '../src/school_glass.js';

const src = fs.readFileSync(new URL('../src/hk_cladding.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('const surface = `'), src.indexOf('const compose = `'));
const tight = (t) => t.replace(/[ \t]*\/\/[^\n`]*/g, '').replace(/\n[ \t]+/g, '\n').replace(/\n{2,}/g, '\n').replace(/([;,{}()=*]) +/g, '$1').replace(/ +([=*{}()])/g, '$1');

test('rx matches a statement with or without spaces round its punctuation', () => {
  assert.ok(rx('float a=b*(c+1.);').test('float a = b * ( c+1. );'));
  assert.ok(rx('float a=b*(c+1.);').test('float a=b*(c+1.);'));
  assert.ok(!rx('float a=b*(c+1.);').test('float a=b*(c+2.);'));
});

for (const [name, text] of [['source', body], ['built (tight)', tight(body)]]) {
  test('every School cladding patch finds its anchor in the ' + name + ' shader', () => {
    const { fs: out, missed } = patchCladding('void main() {\n' + text);
    assert.deepEqual(missed, []);
    assert.ok(out.includes('scBack(q.xy,RW') && out.includes('float RW=W*6.;') && out.includes('tileC'));
    assert.ok(!out.includes('stoneMap,vec2(u,y)'), 'Central stone panels are gone from the School walls');
    assert.equal(SC_GLASS_PATCHES.length, 8);
  });
}
