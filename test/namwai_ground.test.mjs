// The Nam Wai ground is a bilinear heightfield. Box tops are the cell averages, and a neighbour may
// not step by more than 0.25 m (the engine collides with boxes; the visible mesh is the slope).
import test from 'node:test';
import assert from 'node:assert/strict';
import { villageLayout } from '../src/namwai_layout.js';

test('namwai ground is continuous: no flight, no box step over 0.25 m, bilinear midpoints', () => {
  const g = villageLayout().ground;
  assert.equal(g.flights.length, 0);
  let max = 0, low = Infinity;
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const t = g.tops[j * g.nx + i];
    low = Math.min(low, t);
    if (i + 1 < g.nx) max = Math.max(max, Math.abs(t - g.tops[j * g.nx + i + 1]));
    if (j + 1 < g.nz) max = Math.max(max, Math.abs(t - g.tops[(j + 1) * g.nx + i]));
  }
  assert.ok(max <= 0.25, `adjacent box tops differ by ${max.toFixed(3)} m`);
  assert.ok(low >= 0.0 - 1e-6, `a box top sits at ${low}`);
  const x = g.x0 + g.cell * 4, z = g.z0 + g.cell * 4;
  const mid = g.heightAt(x + g.cell / 2, z);
  const avg = (g.heightAt(x, z) + g.heightAt(x + g.cell, z)) / 2;
  assert.ok(Math.abs(mid - avg) < 1e-6, `midpoint ${mid} is not the corner average ${avg}`);
});
