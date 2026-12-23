// Co-op Survival played without a browser on every map: the mode's own host code, the real bots, nav and collision
// (test/helpers/coop_sim.mjs). A bot of the wanted strength stands in for each player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playCoop } from './helpers/coop_sim.mjs';
import { MAP_ORDER } from './helpers/bot_sim.mjs';
import { COOP } from '../src/config_coop.js';

for (const key of MAP_ORDER) {
  test(`${key}: six waves can be played to the end, no enemy is lost, nobody arrives next to a player`, () => {
    const r = playCoop(key, { seed: 303, skill: 'normal', god: true, seconds: 1200, onTick: ({ g, D }) => { if (D.st.wave > 6) g.tdm.over = { win: 0 }; } });
    assert.ok(r.wave > 6, `stuck in wave ${r.wave} with ${r.left} left: ${JSON.stringify(r.waves)}`);
    assert.ok(Math.max(...r.waves.filter((w) => w.secs).map((w) => w.secs)) < 300, JSON.stringify(r.waves));
    assert.ok(r.maxAlive <= COOP.reds);
    assert.ok(r.nearSpawn >= 10, `an enemy arrived ${r.nearSpawn.toFixed(1)} m from a player`);
  });
}

test('a weak player with the buddy gets past the first three waves, and the run does end', () => {
  const runs = ['pier', 'town', 'peak', 'school'].flatMap((k) => [1, 2].map((s) => playCoop(k, { seed: s * 101, skill: 'easy', seconds: 1800 })));
  assert.ok(runs.every((r) => r.over));
  const waves = runs.map((r) => r.wave).sort((a, b) => a - b);
  assert.ok(waves[0] >= 3, waves.join());
  assert.ok(waves[waves.length >> 1] >= 4, waves.join());
});

test('the buddy lifts a fallen player up', () => {
  const runs = [1, 2, 3, 4, 5, 6].map((s) => playCoop('port', { seed: s * 11, skill: 'easy', seconds: 1200 }));
  assert.ok(runs.reduce((a, r) => a + r.revives, 0) >= 1);
});

test('four players meet more enemies than one', () => {
  const size = (humans) => playCoop('town', { seed: 5, humans, god: true, seconds: 400, onTick: ({ g, D }) => { if (D.st.wave > 3) g.tdm.over = { win: 0 }; } }).waves.slice(0, 3).reduce((a, w) => a + w.size, 0);
  assert.ok(size(4) > size(1));
});
