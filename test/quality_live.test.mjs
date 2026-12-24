// A Quality change in a running match (src/quality_live.js): the last frame is held while the new preset's
// programs link, the note reports the steps, and the hold always ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { applyQualityLive, QUALITY_LIVE } = await import('../src/quality_live.js');

function fakeGame(level = 'ultra') {
  const log = [];
  let releaseWorld;
  const game = {
    qualityLevel: level, _sinceDraw: 3, log,
    scaleCtl: { reset: (v) => log.push('scale ' + v) },
    renderer: { shadowMap: { needsUpdate: false } },
    post: {
      setScale: () => {}, setWorldScale: () => {},
      setQuality: (name, o) => log.push('setQuality ' + name + ' prewarm=' + o.prewarm + ' hold=' + game._qualityHold),
      prewarmAsync: (ms, onProgress) => { log.push('world ' + ms); onProgress(0.5); return new Promise((r) => { releaseWorld = () => { onProgress(1); r(true); }; }); },
      warmFrame: async (ms) => { log.push('frame ' + ms + ' hold=' + game._qualityHold); },
    },
    render: () => log.push('render hold=' + game._qualityHold),
    _ensureNormalCells: () => log.push('cells'),
    _paintFrame: async () => { log.push('paint'); },
  };
  return { game, log, world: () => releaseWorld(), grab: () => releaseWorld };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('the frame is held from the call until the new preset has drawn, and the note only moves forward', async () => {
  const { game, log, world } = fakeGame();
  const notes = [];
  const done = applyQualityLive(game, { note: (p) => notes.push(p) });
  assert.equal(game._qualityHold, true, 'held at once, before the first await');
  await tick();
  assert.deepEqual(log.slice(0, 5), ['paint', 'scale 1', 'setQuality ultra prewarm=false hold=true', 'cells', 'world ' + QUALITY_LIVE.worldMs],
    'the note is painted first; the preset is set without the blocking compile');
  assert.equal(game._qualityHold, true, 'still held while the programs link');
  world();
  assert.equal(await done, true);
  assert.equal(game._qualityHold, false);
  assert.equal(game._sinceDraw, 0, 'the held time is not handed to the next frame as one long step');
  assert.equal(game.renderer.shadowMap.needsUpdate, true);
  assert.deepEqual(log.slice(5), ['frame ' + QUALITY_LIVE.frameMs + ' hold=true', 'render hold=true'], 'the first frames are drawn under the hold');
  assert.equal(notes[0], 0);
  assert.equal(notes[notes.length - 1], 1);
  for (let i = 1; i < notes.length; i++) assert.ok(notes[i] >= notes[i - 1], 'progress never goes back: ' + notes.join(' '));
});

test('a second change while the first is linking takes over: one release, on the last preset', async () => {
  const { game, log, world, grab } = fakeGame('ultra');
  const first = applyQualityLive(game, { note: () => {} });
  await tick();
  const releaseFirst = grab();
  game.qualityLevel = 'high';
  const second = applyQualityLive(game, { note: () => {} });
  await tick(); // the second job is now waiting for its own programs
  releaseFirst(); // the first job's wait ends: it must neither draw nor release
  assert.equal(await first, false);
  assert.equal(game._qualityHold, true, 'the later change still holds the frame');
  assert.equal(log.filter((l) => l.startsWith('render')).length, 0, 'the overtaken job drew nothing');
  world();
  assert.equal(await second, true);
  assert.equal(game._qualityHold, false);
  assert.ok(log.includes('setQuality high prewarm=false hold=true'));
  assert.equal(log.filter((l) => l.startsWith('render')).length, 1);
});

test('a failure inside the post chain still ends the hold', async () => {
  const { game } = fakeGame('medium');
  game.post.prewarmAsync = async () => { throw new Error('context lost'); };
  const ok = await applyQualityLive(game, { note: () => {} });
  assert.equal(game._qualityHold, false);
  assert.equal(ok, true, 'the preset is set; the loop draws it');
});

test('without a browser document the note is a no-op', async () => {
  const { game } = fakeGame('low');
  game.post.prewarmAsync = async () => true;
  assert.equal(await applyQualityLive(game), true);
});
