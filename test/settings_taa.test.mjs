// The `taa` setting (temporal AA on High) is hidden from Settings > Picture by design: TAA on High
// stays off for everyone, a saved "on" from an earlier build is ignored, and only the ?taa=on URL parameter
// (tests, measurement) switches it on. Ultra runs its own resolve regardless (src/post.js).
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';

const { readSettings, taaFromParams } = await import('../src/settings_load.js');
const { GROUPS } = await import('../src/menu_settings.js');

test('a saved taa "on" from an earlier build is ignored; other saved settings stay', () => {
  const s = readSettings({ taa: false, fov: 80, lensFx: true }, JSON.stringify({ taa: true, fov: 95, lensFx: false }));
  assert.equal(s.taa, false, 'saved on is treated as off');
  assert.equal(s.fov, 95);
  assert.equal(s.lensFx, false);
  assert.equal(readSettings({ taa: false }, null).taa, false);
  assert.equal(readSettings({ taa: false }, '{"taa":"yes"}').taa, false);
});

test('only the ?taa=on (or 1) URL parameter switches TAA on High on', () => {
  for (const q of ['?taa=on', '?taa=1', '?nolock&taa=on']) assert.equal(taaFromParams(new URLSearchParams(q)), true, q);
  for (const q of ['', '?taa=off', '?taa=0', '?taa', '?taa=yes']) assert.equal(taaFromParams(new URLSearchParams(q)), false, q);
  assert.equal(taaFromParams(null), false);
});

test('the settings menu (start screen and pause card share it) has no TAA row', () => {
  const picture = GROUPS.find((g) => g[0] === 'picture');
  const html = picture[2]();
  assert.doesNotMatch(html, /data-k="taa"|id="[^"]*taa[^"]*"|\btaa\b/i);
  assert.match(html, /lensFx/, 'the other Picture rows are still there');
});
