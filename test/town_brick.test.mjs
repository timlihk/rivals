// Old Town's brick: the plate and the high-tier joints are laid on one bond, so the mortar line the shader
// draws lands on the plate's own joints instead of beside them.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { townMaterials } from '../src/town_surface.js';
import { BRICK, brickHistory } from '../src/town_history.js';

const N = 512; // RECIPES.brick.n
function hash(x, y) {
  let i = Math.imul(x + 371, 1597334677) ^ Math.imul(y + 923, 3812015801);
  i = Math.imul(i ^ (i >>> 16), 2246822519);
  return ((i ^ (i >>> 13)) >>> 0) / 4294967296;
}
// Metres from a point of the plate to the nearest brick joint, as brickHistory works it out.
function jointDistance(u, v) {
  const gx = u * BRICK.cols, gy = v * BRICK.rows;
  const row = Math.floor(gy), id = ((row % BRICK.rows) + BRICK.rows) % BRICK.rows, ry = gy - row;
  const xx = gx + id * 0.5 + hash(id, 19) * 0.48, col = Math.floor(xx), rx = xx - col;
  return Math.min(Math.min(rx, 1 - rx) * (BRICK.size / BRICK.cols), Math.min(ry, 1 - ry) * (BRICK.size / BRICK.rows));
}
const lum = (d, i) => 0.3 * d[i] + 0.6 * d[i + 1] + 0.1 * d[i + 2];

test('the brick bond constants and the shader agree', () => {
  assert.ok(BRICK.cols >= 4 && BRICK.rows >= 12);
  assert.ok(BRICK.joint > 0 && BRICK.joint < BRICK.arris * 0.6, 'the mortar line is narrower than the arris');
  assert.ok(brickHistory.includes(`if(townDetail>.9){`), 'the drawn joints are the high-tier path only');
  for (const value of [BRICK.size, BRICK.cols, BRICK.rows, BRICK.arris, BRICK.joint])
    assert.ok(brickHistory.includes(value.toFixed(4)), `shader carries ${value.toFixed(4)}`);
});

test("the plate's mortar is darker than the brick faces and lies on the shader's bond", () => {
  const data = townMaterials({}).brick.map.image.data;
  let joint = 0, joints = 0, face = 0, faces = 0;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const d = jointDistance((px + 0.5) / N, (py + 0.5) / N), l = lum(data, (py * N + px) * 4);
    if (d < 0.0015) { joint += l; joints++; } else if (d > 0.045) { face += l; faces++; }
  }
  assert.ok(joints > 800 && faces > 10000, `${joints} joint texels, ${faces} face texels`);
  const ratio = joint / joints / (face / faces);
  assert.ok(ratio < 0.9, `the mortar is ${ratio.toFixed(3)} of the face`);
});
