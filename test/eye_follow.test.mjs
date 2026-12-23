// The first-person eye over kerbs, terrace edges, drops, jumps and falls (src/eye_follow.js): the real Player and
// Physics walk over an isolated step at 30, 60 and 120 Hz. The rendered eye height (groundView + eye - landDip)
// may move at most about 1.5 cm per 1/60 s beyond the body's own vertical motion in the air, may not sit more
// than the old 0.25 m clamp above or below the body's settled eye, and never comes near the floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { Player } from '../src/player.js';

const box = (minX, maxX, maxY) => ({ minX, maxX, minY: -3, maxY, minZ: -6, maxZ: 6 });

function walk({ rise, hz, sprint = false, jump = false, secs = 2.2 }) {
  const solids = [box(-100, 100, 0)];
  if (rise > 0) solids.push(box(0, 100, rise)); else if (rise < 0) solids.push(box(-100, 0, -rise));
  const game = { physics: new Physics(solids), time: 0, state: 'live', noise() {}, onPlayerHurt() {},
    audio: { step() {}, land() {}, jump() {} } };
  const p = new Player(game), dt = 1 / hz;
  p.reset(-2.5, Math.max(0, -rise), 0, -Math.PI / 2);
  const keys = new Set(['KeyW']); if (sprint) keys.add('ShiftLeft');
  const input = { keys, down: (k) => keys.has(k), mdx: 0, mdy: 0,
    hit: (k) => jump && k === 'Space' && game.time > 0.25 && game.time < 0.25 + dt * 1.5 };
  const rows = [];
  for (let t = 0; t < secs; t += dt) {
    game.time += dt;
    p.update(dt, input, { fov: 80, sens: 1 });
    const b = p.body;
    rows.push({ feet: b.y, ground: b.onGround, eye: p.groundView.y + p.eyeY() - p.landDip, settled: b.y + p.eyeY() });
  }
  return rows;
}

function measure(rows, hz) {
  let jump = 0, above = 0, below = 0, clear = Infinity;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    const body = b.ground && a.ground ? 0 : b.feet - a.feet;
    jump = Math.max(jump, Math.abs(b.eye - a.eye - body) * hz / 60);
    above = Math.max(above, b.eye - b.settled); below = Math.max(below, b.settled - b.eye);
    clear = Math.min(clear, b.eye - Math.max(b.feet, a.feet));
  }
  return { jump, above, below, clear };
}

const cases = [];
for (const rise of [0.12, 0.25, 0.4, 0.42, -0.12, -0.25, -0.4, -0.42]) for (const sprint of [false, true]) {
  cases.push([`${rise > 0 ? 'step up' : 'step down'} ${Math.abs(rise)} m ${sprint ? 'sprinting' : 'walking'}`, { rise, sprint }]);
}
cases.push(['a jump on flat ground', { rise: 0, jump: true }], ['a jump onto a 0.42 m terrace', { rise: 0.42, jump: true }],
  ['a 1 m fall', { rise: -1 }], ['a 2.5 m fall', { rise: -2.5 }]);

for (const [name, opts] of cases) {
  test(`eye: ${name} moves smoothly at 30, 60 and 120 Hz`, () => {
    for (const hz of [30, 60, 120]) {
      const m = measure(walk({ ...opts, hz }), hz);
      assert.ok(m.jump <= 0.0155, `${hz} Hz: ${(m.jump * 100).toFixed(1)} cm in one 1/60 s frame`);
      assert.ok(m.above <= 0.25 && m.below <= 0.25, `${hz} Hz: eye ${m.above.toFixed(3)} above, ${m.below.toFixed(3)} below`);
      assert.ok(m.clear > 1.2, `${hz} Hz: eye only ${m.clear.toFixed(2)} m above the floor`);
    }
  });
}

test('eye: shots still start at the smoothed eye (the same quantity as the camera before its dip and bob)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/player.js', import.meta.url), 'utf8');
  assert.match(src, /this\._clearEye\(x, b\.y \+ this\.eyeY\(\) \+ this\.stepLag, z\)/);
});
