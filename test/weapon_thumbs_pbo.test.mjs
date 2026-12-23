// The weapon pictures read their pixels back from a render target with three's async read, which binds a
// WebGL2 PIXEL_PACK_BUFFER for the download and deletes it without ever unbinding it
// (node_modules/three/build/three.module.js: createBuffer / bindBuffer(PIXEL_PACK_BUFFER) / deleteBuffer).
// On some drivers (reported on an iPad) deleting the buffer leaves the pack target pointing at a
// dead buffer, and the next readPixels into a plain Uint8Array fails with INVALID_OPERATION: every picture
// after the first comes back blank. So every path out of a thumbnail read - a good read, a rejected read,
// a lost context, an aborted batch - must leave that binding cleared.
// The renderer here is a fake whose read records exactly what three records; the assertions are about the
// binds that reach the GL context, not about the pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { WeaponThumbs, unbindPixelPack } = await import('../src/weapon_thumbs.js');

const PACK = 0x88eb; // gl.PIXEL_PACK_BUFFER
const deadBuffer = { pbo: 'the buffer three deletes and forgets' };

function fakeGl({ lost = false } = {}) {
  const binds = [];
  return {
    PIXEL_PACK_BUFFER: PACK, binds,
    isContextLost: () => lost,
    bindBuffer(target, buffer) { binds.push([target, buffer]); },
  };
}

// three's readRenderTargetPixelsAsync, reduced to what matters here: it binds a fresh pack buffer, reads,
// and never unbinds. `after` may throw (a driver error / a lost context) or return a promise.
function fakeRenderer(gl, after = null) {
  return {
    getContext: () => gl,
    async readRenderTargetPixelsAsync(rt, x, y, w, h, pixels) {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, deadBuffer);
      if (after) await after();
      return pixels;
    },
  };
}

// A WeaponThumbs without start(): the batch state the read path touches, with the drawing and the PNG
// encoding stubbed (those have their own tests), so only the read and the unbind run for real.
function thumbs(renderer) {
  const t = Object.create(WeaponThumbs.prototype);
  t.game = { renderer, MM: {} };
  t.urls = new Map(); t.listeners = new Set(); t.state = 'running';
  t.spans = new Map();
  t.pixels = new Uint8Array(16);
  t.out = {};
  t.studio = { add() {}, remove() {} };
  t.cam = { position: new THREE.Vector3(), left: 0, right: 0, top: 0, bottom: 0, near: 0.01, far: 10,
    updateProjectionMatrix() {}, updateMatrixWorld() {} };
  t._draw = () => {};
  t._encode = async () => 'data:image/png;base64,AAAA';
  return t;
}
const model = (id = 'ar') => ({ id, group: id, node: { traverse() {} },
  ext: { minX: -0.7, maxX: 0.7, minY: -0.12, maxY: 0.14 }, depth: [-0.05, 0.05] });

const lastBind = (gl) => gl.binds.at(-1);

test('an open pack binding is cleared, and a lost context is left alone', () => {
  const gl = fakeGl();
  gl.bindBuffer(PACK, deadBuffer);
  unbindPixelPack({ getContext: () => gl });
  assert.deepEqual(lastBind(gl), [PACK, null], 'the pack target is bound to nothing');

  const lost = fakeGl({ lost: true });
  unbindPixelPack({ getContext: () => lost });
  assert.deepEqual(lost.binds, [], 'a lost context has nothing to restore and must not be touched');

  // no renderer, no context, or a WebGL1 context without the pack target: never throw, never bind
  const webgl1 = { bindBuffer() { throw new Error('a WebGL1 context has no pixel pack target'); } };
  for (const r of [null, undefined, {}, { getContext: () => null }, { getContext: () => webgl1 }]) {
    assert.doesNotThrow(() => unbindPixelPack(r));
  }
});

test('a picture that read back leaves the pack target unbound', async () => {
  const gl = fakeGl();
  const t = thumbs(fakeRenderer(gl));
  await t._renderOne([model()], 'ar');
  assert.equal(t.urls.get('ar'), 'data:image/png;base64,AAAA', 'the picture was stored');
  assert.equal(gl.binds.length, 2, 'exactly one bind by the read and one unbind');
  assert.deepEqual(gl.binds[0], [PACK, deadBuffer]);
  assert.deepEqual(lastBind(gl), [PACK, null]);
});

test('a read that fails still leaves the pack target unbound', async () => {
  const gl = fakeGl();
  const t = thumbs(fakeRenderer(gl, () => { throw new Error('INVALID_OPERATION: readPixels'); }));
  await t._renderOne([model()], 'ar');
  assert.equal(t.urls.get('ar'), null, 'a failed picture falls back to the text tile');
  assert.deepEqual(lastBind(gl), [PACK, null], 'the next read must not inherit a dead pack buffer');
  assert.equal(gl.binds.filter(([, b]) => b !== null).length, 1);
});

test('a batch that ends after a failure (or a lost context) still unbinds', () => {
  const gl = fakeGl();
  gl.bindBuffer(PACK, deadBuffer); // left behind by a read whose await never came back
  const t = thumbs(fakeRenderer(gl));
  t.state = 'running';
  t.hdr = { dispose() {} }; t.out = { dispose() {} }; t.mat = { dispose() {} };
  t.quad = { geometry: { dispose() {} } };
  t.quadScene = {}; t.studio = {}; t.canvas = {}; t.ctx = {}; t.pixels = new Uint8Array(0);
  t.timing = { start: 0, end: 0, worst: 0, steps: [] };
  t._finish([]);
  assert.deepEqual(lastBind(gl), [PACK, null]);
  assert.equal(t.state, 'done');
});
