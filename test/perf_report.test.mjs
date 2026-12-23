// The ?perf=1 readout (src/perf_report.js) is opt-in: without the flag nothing of the game is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { perfWanted, installPerfReport } from '../src/perf_report.js';

test('only perf=1 turns the readout on', () => {
  assert.equal(perfWanted('?perf=1'), true);
  assert.equal(perfWanted('?nolock&perf=1&q=tablet'), true);
  assert.equal(perfWanted(''), false);
  assert.equal(perfWanted('?perf=0'), false);
  assert.equal(perfWanted('?perf'), false);
});

test('without the flag no game method is wrapped and nothing is installed', () => {
  const startMatch = () => {}, frame = () => {}, ensureArena = () => {};
  const g = { startMatch, _frame: frame, ensureArena, teamStart: startMatch, loadMap: ensureArena };
  assert.equal(installPerfReport(g, '?nolock'), null);
  assert.equal(g.startMatch, startMatch);
  assert.equal(g._frame, frame);
  assert.equal(g.ensureArena, ensureArena);
  assert.equal(g.perfReport, undefined);
});
