// Old Town's ashlar: the plate and the joints the shader draws over it are laid on one bond, so the mortar
// lies where the shader puts it and reads clearly against the face of the stone.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { townMaterials, ASHLAR } from '../src/town_surface.js';
import { stoneHistory, ASHLAR_JOINT } from '../src/town_history.js';

const N = ASHLAR.n, ROWS = ASHLAR.rows, COLS = ASHLAR.cols, ARRIS = ASHLAR_JOINT.arris; // metres, as in stoneHistory
const lum = (d, i) => 0.3 * d[i] + 0.6 * d[i + 1] + 0.1 * d[i + 2];
const inset = (row, col) => ASHLAR.inset[row * COLS + ((col % COLS) + COLS) % COLS];
// The bond as the shader works it out (src/town_history.js `stoneHistory`): metres from a point of the plate
// (x in stones along its course, y in courses up it) to the nearest joint. `shift` moves the whole bond.
function jointDistance(x, y, shift = ASHLAR.shift) {
  const row = Math.floor(y), id = ((row % ROWS) + ROWS) % ROWS, ry = y - row;
  const xx = x + id * 0.5 + shift[id], col = Math.floor(xx), rx = xx - col;
  const a = rx - inset(id, col), b = rx - 1 - inset(id, col + 1);
  let lo = a, hi = -b; // the stone's distances from its two ends
  if (a < 0) { hi = -a; lo = a + 1 + inset(id, col) - inset(id, col - 1); } else if (b > 0) { lo = b; hi = 1 - b - inset(id, col + 1) + inset(id, col + 2); }
  const qx = Math.max(ARRIS - (Math.min(lo, hi) * ASHLAR.size) / COLS, 0), qy = Math.max(ARRIS - (Math.min(ry, 1 - ry) * ASHLAR.size) / ROWS, 0);
  return ARRIS - Math.hypot(qx, qy);
}
// Mean luminance of the plate's mortar (where the shader draws its line) against that of the stone faces.
function mortarAgainstFace(data, shift = ASHLAR.shift, dy = 0) {
  let joint = 0, joints = 0, face = 0, faces = 0;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const d = jointDistance(((px + 0.5) / N) * COLS, ((py + 0.5) / N) * ROWS + dy, shift), l = lum(data, (py * N + px) * 4);
    if (d < 0.002) { joint += l; joints++; } else if (d > ARRIS - 1e-6) { face += l; faces++; }
  }
  return { ratio: joint / joints / (face / faces), joints, faces };
}

test('the ashlar bond has stones of mixed length and the shader is given the plate\'s own tables', () => {
  assert.equal(ASHLAR.shift.length, ROWS);
  assert.equal(ASHLAR.inset.length, ROWS * COLS);
  const lengths = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const length = 1 + inset(row, col + 1) - inset(row, col);
    assert.ok(length > 0.5 && length < 1.5, `stone ${row},${col} is ${length} stones long`);
    lengths.push(length);
  }
  assert.ok(Math.max(...lengths) - Math.min(...lengths) > 0.5, 'the lengths vary');
  const glsl = stoneHistory(ASHLAR);
  for (const table of [ASHLAR.shift, ASHLAR.inset]) assert.ok(glsl.includes(`(${table.map((v) => v.toFixed(4)).join(',')})`), 'the table is in the shader');
});

test("the plate's mortar lies where the shader draws its joints, and nowhere else", () => {
  const data = townMaterials({}).stone.map.image.data;
  const on = mortarAgainstFace(data);
  assert.ok(on.joints > 4000 && on.faces > 200000, `${on.joints} joint texels, ${on.faces} face texels`);
  assert.ok(on.ratio < 0.86, `the mortar is ${on.ratio.toFixed(3)} of the face`);
  // the same reading half a stone and half a course off the bond finds stone: the assertion above is about
  // where the mortar is
  const off = mortarAgainstFace(data, ASHLAR.shift.map((s) => s + 0.5), 0.5);
  assert.ok(off.ratio > 0.97, `off the bond the reading is ${off.ratio.toFixed(3)}`);
});
