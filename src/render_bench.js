// GPU measurements behind the quality decisions:
//   syncCost(renderer, t0)  ms from the start of a frame's draw to the moment the GPU has finished it
//                           (a 1-pixel readPixels); src/main.js and the scale controller use it
//   runBench(game)          the desktop 'auto' benchmark that picks ultra when there is headroom
import * as THREE from 'three';
import { RENDER } from './config_render.js';
import { benchPick } from './render_math.js';
import { unbindPixelPack } from './weapon_thumbs.js';

const _size = new THREE.Vector2();
const _px = new Uint8Array(4);

// ms from `t0` (the start of the frame's draw) to the moment the GPU has finished it.
export function syncCost(renderer, t0) {
  const gl = renderer.getContext(), px = _px;
  // The loadout thumbnails read back asynchronously (src/weapon_thumbs.js), which leaves a pixel-pack
  // buffer bound and makes a plain readPixels fail. three's state cache does not track this target, so
  // unbind it directly.
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return performance.now() - t0;
}

// Returns { pick: 'ultra' | 'high', ms: median frame ms (scaled to 1600 x 900) }.
export function runBench(game) {
  const B = RENDER.ultra.bench, r = game.renderer, gl = r.getContext(), px = _px;
  const times = [];
  for (let i = 0; i < B.warm + B.frames; i++) {
    const t = performance.now();
    game.render(1 / 60);
    unbindPixelPack(r);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (i >= B.warm) times.push(performance.now() - t);
  }
  r.getDrawingBufferSize(_size);
  const pixels = _size.x * _size.y;
  const s = [...times].sort((a, b) => a - b);
  return { times: times.map((t) => +t.toFixed(1)), pick: benchPick(times, pixels, B), ms: +(s[s.length >> 1] * (1600 * 900) / Math.max(1, pixels)).toFixed(2) };
}
