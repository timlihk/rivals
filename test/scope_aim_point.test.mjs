// The scope picture may not move the aim: the reticle centre is the shot line at every range, the range bars sit
// at the true hold-over, the optic table is what it was, and the display-pass wrapper never moves the image.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OPTICS, sightFov, holdOverMils, sensitivityScale } from '../src/aim_optics.js';
import { WEAPON_OPTICS } from '../src/aim_controls.js';
import { reticleView, projectPoint, pxPerMrad } from '../src/reticle_math.js';
import { reticleSpec, addHoldMarks, RETICLE_CFG } from '../src/reticle_spec.js';
import { SCOPE_CFG, SCOPE_TIERS } from '../src/scope_overlay_math.js';
import { scopeGradeSource, SCOPE_GRADE } from '../src/scope_overlay_shaders.js';
import { FinalShader } from '../src/render_passes.js';
import { ULTRA_FINAL_FS } from '../src/render_ultra_shaders.js';

const SIZES = [[1600, 900, 1], [1280, 720, 1], [1024, 768, 2]];
const TUBES = [['prism3', 0], ['acog', 0], ['dmr', 0], ['sniper', 0], ['sniper', 1], ['sniper', 2]];
const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);

// a camera somewhere, looking somewhere: the shot line is its forward axis from its position
function scopedCamera(id, step, w, h) {
  const cam = new THREE.PerspectiveCamera(sightFov(id, step), w / h, 0.05, 2000);
  cam.position.set(12.5, 1.62, -7.25);
  cam.rotation.set(0.07, 0.9, 0, 'YXZ');
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}
function toPixels(cam, point, w, h) {
  const p = point.clone().project(cam);
  return { x: (p.x * 0.5 + 0.5) * w, y: (p.y * 0.5 + 0.5) * h };
}

test('the reticle centre is the shot line at 25, 100 and 300 m, on every tube, zoom step and screen', () => {
  for (const [id, step] of TUBES) for (const [cw, ch, dpr] of SIZES) {
    const w = cw * dpr, h = ch * dpr, cam = scopedCamera(id, step, w, h);
    const view = reticleView({ fovDeg: cam.fov, widthPx: w, heightPx: h });
    const centre = projectPoint(0, 0, view);
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    for (const range of [25, 100, 300]) {
      const hit = toPixels(cam, cam.position.clone().addScaledVector(fwd, range), w, h);
      close(hit.x, centre.x, 1e-3);
      close(hit.y, centre.y, 1e-3);
    }
    close(centre.x, w / 2, 0);
    close(centre.y, h / 2, 0);
  }
});

test('every tube reticle has its aiming mark at (0, 0) mrad with no lens offset', () => {
  for (const id of ['bdc', 'mildot', 'mildot_hash']) {
    const s = reticleSpec(id);
    const atCentre = s.primitives.filter((p) => !p.la && !p.lb && (Math.hypot(p.a[0], p.a[1]) < 0.25 || Math.hypot(p.b[0], p.b[1]) < 0.25));
    assert.ok(atCentre.some((p) => p.illum === 1), id + ': a lit mark on the aiming point');
    // lens-anchored marks (posts, connecting wires) lie on the axes through the centre: they cannot pull the eye off it
    for (const p of s.primitives.filter((q) => q.la || q.lb)) {
      const la = p.la || [0, 0], lb = p.lb || [0, 0];
      assert.ok((la[0] === 0 && lb[0] === 0 && p.a[0] === 0 && p.b[0] === 0) || (la[1] === 0 && lb[1] === 0 && p.a[1] === 0 && p.b[1] === 0), id + ': post off axis');
    }
  }
});

test('a range bar sits where a round that has dropped lands on screen, whatever the engraving scale', () => {
  const rows = [{ rangeM: 100, dropM: 0.21 }, { rangeM: 200, dropM: 0.93 }, { rangeM: 300, dropM: 2.4 }];
  for (const [id, step] of TUBES) for (const [cw, ch, dpr] of SIZES) {
    const w = cw * dpr, h = ch * dpr, cam = scopedCamera(id, step, w, h);
    const scale = SCOPE_CFG.reticleScale[id];
    const s = addHoldMarks({ primitives: [] }, rows, scale);
    const ppm = pxPerMrad(cam.fov, h) * scale; // what ScopeOverlay.update gives the reticle layer
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    rows.forEach((row, i) => {
      const bar = s.primitives.filter((p) => p.digit === undefined)[i];
      assert.equal(bar.a[1], bar.b[1]);
      assert.equal(bar.a[1] * scale, -holdOverMils(row.dropM, row.rangeM));
      assert.ok(!bar.la[1] && !bar.lb[1], 'the lens offset is sideways only');
      const land = cam.position.clone().addScaledVector(fwd, row.rangeM).addScaledVector(up, -row.dropM);
      close(h / 2 + bar.a[1] * ppm, toPixels(cam, land, w, h).y, 1e-3);
    });
  }
});

test('range labels keep a readable height and their columns do not overlap at 720p', () => {
  const h = RETICLE_CFG.hold, lensPx = SCOPE_CFG.radius * 720;
  assert.ok(h.labelPx >= 13, 'label height, CSS px');
  const widthPx = h.labelPx * (2 * RETICLE_CFG.number.advance + RETICLE_CFG.number.cell); // three digits
  assert.ok(h.columnLens * lensPx > widthPx + 2, 'column pitch ' + h.columnLens * lensPx + ' vs label ' + widthPx);
  assert.ok(h.startLens + 2 * h.columnLens + h.tickLens < RETICLE_CFG.post.fromLens, 'the bars end before the posts');
});

test('the optic table is unchanged: magnifications, field of view and sensitivity', () => {
  const mags = Object.fromEntries(Object.entries(OPTICS.sights).map(([id, s]) => [id, s.mags]));
  assert.deepEqual(mags, { iron: [1.25], reddot: [1.35], holo: [1.5], prism3: [3], acog: [4], dmr: [6], sniper: [4, 8, 12] });
  assert.equal(OPTICS.baseFovDeg, 60);
  close(sightFov('sniper', 0), 2 * Math.atan(Math.tan(30 * Math.PI / 180) / 4) * 180 / Math.PI, 1e-9);
  close(sensitivityScale(sightFov('sniper', 2)), Math.tan(sightFov('sniper', 2) * Math.PI / 360) / Math.tan(30 * Math.PI / 180), 1e-12);
  assert.deepEqual([OPTICS.sensCoef, OPTICS.sensMin, OPTICS.sensMax], [1, 0.05, 4]);
  const tubes = Object.fromEntries(['qbz191', 'sniper', 'm82', 'qbu203', 'bazooka', 'railgun', 'crossbow'].map((id) => [id, WEAPON_OPTICS[id]]));
  assert.deepEqual(tubes, { qbz191: 'prism3', sniper: 'sniper', m82: 'sniper', qbu203: 'sniper', bazooka: 'acog', railgun: 'dmr', crossbow: 'acog' });
});

test('the display-pass wrapper keeps the image where it is and only blurs when asked', () => {
  for (const src of [FinalShader.fragmentShader, ULTRA_FINAL_FS]) {
    const out = scopeGradeSource(src);
    assert.equal(out.split('void main()').length, 2, 'one main');
    assert.equal(out.split('void gradeFrame()').length, 2);
    assert.equal(out.split(/\bvarying\s+vec2\s+vUv\s*;/).length, 2, 'the varying is still declared once');
    const [grade, scope] = out.split('float scopeIgn');
    assert.ok(!/\bvUv\b/.test(grade.replace(/varying\s+vec2\s+vUv\s*;/, '')), 'the grade reads sUv only');
    const main = scope.slice(scope.indexOf('void main()'));
    // the first thing main does is the unmodified frame at the pixel's own coordinates
    assert.match(main, /void main\(\) \{\s*sUv = vUv;\s*gradeFrame\(\);\s*if \(uAlpha <= 0\.0\) return;/);
    assert.ok(!main.includes('texture2D'), 'the picture through the glass is never resampled');
    const lens = main.slice(main.indexOf('if (radius < 1.0)'), main.indexOf('} else {'));
    assert.ok(!lens.includes('gradeFrame') && !lens.includes('sUv'), 'inside the glass: colour only');
    assert.ok(main.includes('if (uBlur > 0.0'), 'the blur is behind its switch');
  }
  assert.throws(() => scopeGradeSource('void main() {}'), /unexpected/);
  assert.equal(SCOPE_TIERS.low.blur, 0);
  assert.equal(SCOPE_TIERS.medium.blur, 0, 'the tablet tier never blurs');
  assert.ok(SCOPE_TIERS.high.blur > 0 && SCOPE_GRADE.taps >= 6);
  assert.ok(SCOPE_GRADE.housing > 1 && SCOPE_CFG.radius * SCOPE_GRADE.housing > 0.5, 'the housing runs off the top and bottom');
});
