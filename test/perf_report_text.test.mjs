import test from 'node:test';
import assert from 'node:assert/strict';
import { reportText, worstFrames } from '../src/perf_report_text.js';

const base = {
  build: '1208-0700', when: '2026-12-08T10:00:00Z', ua: 'test', device: 'tablet', tier: 'tablet', autoQuality: true,
  fpsCap: 60, dpr: 2, canvas: [2078, 1444], chain: [1696, 1179], scale: 1, map: 'town', mode: 'duel',
  marks: { nav: 0, html: 56, script: 119, menu: 212, deploy: 1750, arenaStart: 2100, arenaEnd: 3000, arena: 3180, live: 6150 },
  frames: [16, 17, 30, 60, 16], worstFrames: [{ atS: 3.2, ms: 60 }],
};

test('the report lists the load phases, the match phases and the frame statistics', () => {
  const t = reportText(base);
  assert.match(t, /tier tablet \(auto\)/);
  assert.match(t, /internal 1696x1179/);
  assert.match(t, /first menu frame\s+212 ms/);
  assert.match(t, /arena build\s+900 ms/);
  assert.match(t, /deploy -> first arena frame\s+1430 ms/);
  assert.match(t, /frames in the fight {2}n 5/);
  assert.match(t, /average 27.8 ms {2}1% low 60 ms {2}worst 60 ms/);
  assert.match(t, /over 25 ms 2 {2}over 50 ms 1/);
  assert.match(t, /longest at 3.2 s \(60 ms\)/);
});

test('missing marks leave their lines out instead of printing nonsense', () => {
  const t = reportText({ ...base, marks: { nav: 0, html: 40 }, frames: [] });
  assert.match(t, /page received\s+40 ms/);
  assert.doesNotMatch(t, /first menu frame/);
  assert.match(t, /no deploy timed/);
  assert.match(t, /average - {2}1% low -/);
});

test('worstFrames picks the longest frames, longest first, with their times', () => {
  assert.deepEqual(worstFrames([16, 40, 17, 90, 33], [0, 1.04, 2, 3.06, 4], 2), [{ atS: 3.1, ms: 90 }, { atS: 1, ms: 40 }]);
  assert.deepEqual(worstFrames([], [], 3), []);
});
