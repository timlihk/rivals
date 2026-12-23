// Old Town's parked vehicles: the paint shader is given each vehicle's own frame, and the door gaps in that
// frame are where the body's shut-line cells are.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { townCarTemplate, townCarLines } from '../src/town_car_shapes.js';

test("each vehicle's shut-line data describes its own doors", () => {
  const seen = [];
  for (const kind of ['hatch', 'truck']) {
    const lines = townCarLines(kind), [body] = townCarTemplate(kind), n = body.z.length;
    assert.equal(lines.gaps.length, 3);
    assert.ok(lines.sill > 0 && lines.sill < lines.belt && lines.belt < 1.2, `${kind}: sill ${lines.sill} below belt ${lines.belt}`);
    assert.ok(lines.halfWidth > 0.4 && lines.halfWidth < 1, `${kind}: half width ${lines.halfWidth}`);
    assert.equal(new Set(lines.gaps).size, 3, 'two gaps never share an x');
    // the dark cells on the flank between the sill and the belt: the shut lines, 6 mm either side of each gap
    const flank = [];
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (body.c[k] < 0.002 && body.c[k + 1] < 0.002 && body.c[k + 2] < 0.002 && Math.abs(body.p[k + 2]) > lines.halfWidth * 0.6 && body.p[k + 1] > lines.sill && body.p[k + 1] < lines.belt) flank.push(body.p[k]);
    }
    assert.ok(flank.length > 20, `${kind}: ${flank.length} shut-line vertices`);
    for (const gap of lines.gaps) {
      if (gap === 9) continue; // the marker for a door this vehicle does not have
      const on = flank.filter((x) => Math.abs(x - gap) < 0.007);
      assert.ok(on.length > 4, `${kind}: ${on.length} shut-line vertices at the gap x = ${gap}`);
      const maxX = Math.max(...Array.from({ length: n }, (_, i) => body.p[i * 3])), minX = Math.min(...Array.from({ length: n }, (_, i) => body.p[i * 3]));
      assert.ok(gap > minX && gap < maxX, `${kind}: the gap x = ${gap} is on the body`);
    }
    seen.push(lines.gaps);
  }
  assert.notDeepEqual(seen[0], seen[1], 'the two vehicles have different doors');
});
