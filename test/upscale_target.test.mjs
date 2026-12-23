// The world upscale (src/upscale_pass.js) must leave bound the render target it found. The post chain
// calls it right before EffectComposer.render, which restores "the target bound before it" at its end: a target
// left bound here (the 4x MSAA scene target) became the target every later frame ended on, and every 1-pixel
// readPixels sync of the page failed (GL_INVALID_OPERATION) from the first frame at a world scale below 1 on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldUpscale } from '../src/upscale_pass.js';

const fakeRenderer = (start) => {
  const calls = [];
  return {
    autoClear: true, rt: start, calls,
    getRenderTarget() { return this.rt; },
    setRenderTarget(t) { this.rt = t; calls.push(t); },
    render() { calls.push('draw'); },
  };
};
// the world is drawn into the scene target's corner; the upscale's own targets are chain-sized
const vp = () => ({ set() {} });
const targets = (up) => { up.mid = { texture: { name: 'mid' }, viewport: vp() }; up.lowAA = { texture: { name: 'aa' }, viewport: vp() }; up.w = 4; up.h = 4; };

for (const start of [null, { name: 'someone' }]) {
  test(`render() restores the bound target (${start ? 'a target' : 'the canvas'}) and autoClear`, () => {
    const up = new WorldUpscale();
    targets(up);
    const r = fakeRenderer(start), out = { name: 'post.scene', texture: { name: 'scene' } };
    up.render(r, out);
    assert.equal(r.rt, start, 'the target bound before the call is bound again');
    assert.equal(r.autoClear, true);
    assert.ok(r.calls.includes(out), 'the upscale still drew into the scene target');
    assert.equal(r.calls.filter((c) => c === 'draw').length, 3, 'edge AA, EASU and RCAS: three draws');
  });
}

test('render() restores the target even when a draw throws', () => {
  const up = new WorldUpscale();
  targets(up);
  const r = fakeRenderer(null);
  r.render = () => { throw new Error('lost context'); };
  assert.throws(() => up.render(r, { name: 'post.scene', texture: { name: 'scene' } }));
  assert.equal(r.rt, null);
  assert.equal(r.autoClear, true);
});

// the redirected air composite leaves the finish target (mid, with edge AA on) at the world's rect;
// EASU must fill the whole of mid, or RCAS outputs a crop of the world instead of the upscaled world (measured:
// the ?scale=0.7 stills showed the lower-left 70% of the view and dark elsewhere).
test('render() draws EASU over the whole of mid whatever viewport it was left with', () => {
  const up = new WorldUpscale();
  const seen = [];
  const box = (name) => { const v = { x: 0, y: 0, z: 2, w: 2, set(a, b, c, d) { Object.assign(this, { x: a, y: b, z: c, w: d }); } }; return { texture: { name }, viewport: v, name }; };
  up.mid = box('mid'); up.lowAA = box('aa'); up.fw = 10; up.fh = 6; up.w = 7; up.h = 4;
  const r = fakeRenderer(null);
  r.render = () => { if (r.rt === up.mid) seen.push({ ...up.mid.viewport }); };
  up.render(r, { name: 'post.scene', texture: { name: 'scene' } }, up.mid);
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].x, seen[0].y, seen[0].z, seen[0].w], [0, 0, 10, 6]);
});
