import test from 'node:test';
import assert from 'node:assert/strict';
import { rank, timeline } from '../tools/firstminute-analyze.mjs';
import { counters, installCounters } from '../tools/firstminute-gl.mjs';
import { auditLayouts } from '../tools/firstminute-layouts.mjs';

test('timeline clips cross-frame costs and aligns main-thread samples to the live mark', () => {
  const F = { start: [20, 40] };
  const tl = { t: { end: 100 }, longTasks: [{ start: 30, dur: 64 }] };
  const trace = [
    { name: 'fm-origin', ts: 1020000 }, { name: 'Layout', ts: 1045000, dur: 8000 },
    { name: 'MinorGC', ts: 1040000, dur: 5000, tid: 9 },
    { name: 'MajorGC', ts: 1060000, dur: 7000 }, { name: 'RunTask', ts: 1040000, dur: 64500 },
  ];
  const profile = { nodes: [{ id: 1, callFrame: { functionName: 'draw', lineNumber: 0, columnNumber: 1 } }],
    startTime: 1000000, samples: [1], timeDeltas: [60000] };
  const { tasks } = timeline(F, tl, profile, trace, 10);
  assert.deepEqual(F.layout, [5, 3]);
  assert.deepEqual(F.gc, [0, 7]);
  assert.equal(tasks.length, 1);
  assert.deepEqual(tasks[0].samples, [['draw@1:2', 1]]);
});

test('rank counts whole frame once and leaves large unexplained gaps unresolved', () => {
  const F = Object.fromEntries([...counters, 'layout','style','gc','image','nav','hud','update','render','main','driver','work','start']
    .map(k => [k, [0, 0, 0]]));
  F.gap = [33, 33.3, 51];
  F.render[1] = 25; F.links[2] = 1;
  const { ranked } = rank(F, { t: { end: 150 } }, () => []);
  assert.deepEqual(ranked.map(r => [r.cause, r.total]), [['unresolved gap', 51], ['render', 33.3]]);
});

test('WebGL payload counters distinguish offset uploads, sync reads and polls', () => {
  class Context {
    RGBA = 1; UNSIGNED_BYTE = 2;
    bufferSubData() {} texImage2D() {} texSubImage2D() {} compressedTexImage2D() {}
    readPixels() {} getBufferSubData() {} clientWaitSync() {}
  }
  globalThis.window = {};
  globalThis.WebGL2RenderingContext = Context;
  globalThis.HTMLImageElement = class {};
  try {
    const gl = Object.fromEntries(counters.map(k => [k, 0]));
    installCounters({ gl }, () => 0);
    const c = new Context();
    c.texImage2D(0, 0, 1, 2, 4, 0, 1, 2, null);
    c.texSubImage2D(0, 0, 0, 0, 1, 2, { width: 3, height: 4 });
    c.compressedTexImage2D(0, 0, 0, 32, 32, 0, new Uint8Array(50), 8, 32);
    c.bufferSubData(1, 0, new Float32Array(8), 2, 4);
    assert.equal(gl.texBytes, 80);
    assert.equal(gl.bufBytes, 16);
    c.clientWaitSync(null, 0, 0);
    c.readPixels(0, 0, 1, 1, 1, 2, 0);
    assert.equal(gl.syncReads, 0);
    c.getBufferSubData();
    c.readPixels(0, 0, 1, 1, 1, 2, new Uint8Array(4));
    assert.equal(gl.syncReads, 2);
  } finally {
    delete globalThis.window;
    delete globalThis.WebGL2RenderingContext;
    delete globalThis.HTMLImageElement;
  }
});

test('layout audit separates vertex formats, divisors, targets and blend state across VAOs', () => {
  const fm = { n: -1 }, handlers = {}, gl = { BLEND: 3042 };
  const wrap = (obj, k, fn) => { handlers[k] = (...args) => fn(obj, () => {}, args); };
  const draw = auditLayouts(fm, wrap, gl);
  const submit = rt => draw({ id: 1 }, 'drawElements', [4, 3, 5123], null, null, rt);
  const setup = (vao, size) => {
    handlers.bindVertexArray(vao);
    handlers.vertexAttribPointer(0, size, 5126, false, 0, 0);
    handlers.enableVertexAttribArray(0);
    submit();
  };
  const first = {};
  setup(first, 3);
  fm.n = 1;
  setup({}, 3);
  setup({}, 2);
  handlers.bindVertexArray(first);
  submit();
  handlers.vertexAttribDivisor(0, 1);
  submit();
  handlers.enable(gl.BLEND);
  submit();
  submit({ texture: { type: 1016, format: 1023 } });
  assert.deepEqual(fm.layouts.map(x => x.at), [-1, 1, 1, 1, 1]);
  assert.notEqual(fm.layouts[0].attributes, fm.layouts[2].attributes);
  assert.notEqual(fm.layouts[2].state, fm.layouts[3].state);
  assert.notEqual(fm.layouts[3].target, fm.layouts[4].target);
});
