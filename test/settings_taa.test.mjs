// The `taa` setting (temporal AA on High) is hidden from Settings > Picture by design. High runs TAA
// for everyone (4x multisampling cost High its 60 fps on a desktop GPU); a saved value from an earlier build is
// ignored, and only the ?taa=off URL parameter (A/B pictures, measurement) switches back to multisampling. Ultra
// runs its own resolve regardless (src/post.js).
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';

const { readSettings, taaFromParams } = await import('../src/settings_load.js');
const { GROUPS } = await import('../src/menu_settings.js');

test('a saved taa value from an earlier build is ignored; other saved settings stay', () => {
  const s = readSettings({ taa: true, fov: 80, lensFx: true }, JSON.stringify({ taa: false, fov: 95, lensFx: false }));
  assert.equal(s.taa, true, 'a saved off is treated as on');
  assert.equal(s.fov, 95);
  assert.equal(s.lensFx, false);
  assert.equal(readSettings({ taa: true }, null).taa, true);
  assert.equal(readSettings({ taa: true }, '{"taa":"no"}').taa, true);
});

test('only the ?taa=off (or 0) URL parameter switches TAA on High off', () => {
  for (const q of ['?taa=off', '?taa=0', '?nolock&taa=off']) assert.equal(taaFromParams(new URLSearchParams(q)), false, q);
  for (const q of ['', '?taa=on', '?taa=1', '?taa', '?taa=no']) assert.equal(taaFromParams(new URLSearchParams(q)), true, q);
  assert.equal(taaFromParams(null), true);
});

test('the settings menu (start screen and pause card share it) has no TAA row', () => {
  const picture = GROUPS.find((g) => g[0] === 'picture');
  const html = picture[2]();
  assert.doesNotMatch(html, /data-k="taa"|id="[^"]*taa[^"]*"|\btaa\b/i);
  assert.match(html, /lensFx/, 'the other Picture rows are still there');
});
