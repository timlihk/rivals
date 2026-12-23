// Near tyre section (src/vehicle_wheel_tyre.js, src/vehicle_wheel_styles.js): a smooth round section with
// 32 near segments, tread as low-contrast crown shading only, a clean uniform sidewall, triangle budgets
// per lod, and a steel-wheel finish that still reads in shade.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { wheelParts, BUDGET } = await import('../src/props_wheels.js');
const { TYRE_SEG } = await import('../src/vehicle_wheel_tyre.js');
const { finishOf } = await import('../src/vehicle_wheel_styles.js');

const SIZE = { car: { r: 0.32, w: 0.205 }, truck: { r: 0.46, w: 0.3 } };
const tyre = (style = 'alloy5', lod = 'near', r = 0.32, w = 0.205, extra = {}) => {
  const P = { paint: [], trim: [], glass: [], plate: [], tyre: [] };
  wheelParts(P, 0, 0, 0, { r, w, side: 1, lod, style, dirt: 0.3, ...extra });
  return P.trim[0];
};

test('near tyre is round: every crown ring vertex sits at exactly radius r', () => {
  const r = 0.32, w = 0.205, g = tyre('alloy5', 'near', r, w), p = g.attributes.position;
  let crown = 0, maxRho = 0;
  for (let i = 0; i < p.count; i++) {
    const rho = Math.hypot(p.getX(i), p.getY(i)), z = p.getZ(i);
    maxRho = Math.max(maxRho, rho);
    if (Math.abs(z) <= w * 0.3 + 1e-6 && rho > r * 0.95) {
      crown++;
      assert.ok(Math.abs(rho - r) < 1e-6, `crown vertex ${i} radius ${rho} != ${r}`);
    }
  }
  assert.ok(crown >= TYRE_SEG.near * 2, `crown vertices ${crown} (32-segment rings)`);
  assert.ok(maxRho <= r + 1e-6, `no vertex pushes past the tyre radius (${maxRho})`);
  assert.equal(TYRE_SEG.near, 32);
  assert.equal(TYRE_SEG.mid, 12);
  assert.equal(TYRE_SEG.far, 10);
});

test('sidewall vertex colours are uniform and crown grooves are subtle shading only', () => {
  const r = 0.32, w = 0.205, g = tyre('alloy5'), p = g.attributes.position, c = g.attributes.color;
  let sideMin = Infinity, sideMax = -Infinity, sideCount = 0;
  const crown = new Map();
  for (let i = 0; i < p.count; i++) {
    const rho = Math.hypot(p.getX(i), p.getY(i)), z = p.getZ(i), r0 = c.getX(i);
    const isCrown = Math.abs(rho - r) < 1e-5 && Math.abs(z) <= w * 0.28 + 1e-6;
    if (isCrown) crown.set(r0.toFixed(5), r0);
    else if (Math.abs(z) > w * 0.32) {
      sideCount++;
      sideMin = Math.min(sideMin, r0);
      sideMax = Math.max(sideMax, r0);
    }
  }
  assert.ok(sideCount >= TYRE_SEG.near * 2, `sidewall vertices ${sideCount}`);
  assert.ok(sideMax - sideMin < 1e-5, `sidewall colour spread ${sideMax - sideMin}`);
  const shades = [...crown.values()].sort((a, b) => a - b);
  assert.ok(shades.length >= 2, 'crown has darker groove shading');
  const ratio = shades[0] / shades[shades.length - 1];
  assert.ok(ratio > 0.5 && ratio < 0.9, `low-contrast groove ratio ${ratio}`);
  // The sidewall keeps the base rubber colour, not the groove shade.
  assert.ok(Math.abs(sideMin - shades[shades.length - 1]) < 1e-5, 'groove shading must not bleed onto the sidewall');
});

test('every wheel stays inside its triangle budget at every lod and style', () => {
  for (const style of ['alloy5', 'alloy10', 'steel', 'cap', 'truck']) {
    const s = style === 'truck' ? SIZE.truck : SIZE.car;
    for (const lod of ['near', 'mid', 'far']) {
      for (const v of [{}, { flat: true }, { missing: true }]) {
        const P = { paint: [], trim: [], glass: [], plate: [], tyre: [] };
        wheelParts(P, 0, 0, 0, { ...s, style, lod, side: 1, dirt: 0.3, ...v });
        const tris = P.trim.reduce((n, g) => n + g.index.count / 3, 0);
        assert.ok(tris > 0 && tris <= BUDGET[lod], `${style} ${lod} ${JSON.stringify(v)}: ${tris} > ${BUDGET[lod]}`);
      }
    }
  }
  assert.ok(BUDGET.near <= 1100, `near budget ${BUDGET.near}`);
});

test('pressed steel wheels have a bright finish that does not vanish in shade', () => {
  const f = finishOf('steel');
  assert.ok(f.c[0] > 0.45 && f.metal < 0.5, `steel finish ${JSON.stringify(f)}`);
  assert.ok(finishOf('alloy5', 'silver').metal < 0.7 && finishOf('alloy10', 'gunmetal').c[0] > 0.35, 'alloy finishes keep a diffuse base');
});
