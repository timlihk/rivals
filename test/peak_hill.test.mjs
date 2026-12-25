// The Peak backdrop: hillside heightfield, woodland placement, blasted rock meshes and the city stay where
// the play area and the view need them.
import test from 'node:test';
import assert from 'node:assert/strict';

const { peakHillY, shoreZ, urbanAt, hillGeometry } = await import('../src/peak_hill.js');
const { plantWoods } = await import('../src/peak_woods.js');
const { craggyMass, craggyY, gorgeWalls, trackY } = await import('../src/peak_rock.js');
const { fbm, ridged, vnoise } = await import('../src/peak_noise.js');
const { PEAK_HILL, PEAK_WOODS } = await import('../src/peak_hill_config.js');

test('peak noise stays in 0..1 and is deterministic', () => {
  for (let i = 0; i < 200; i++) {
    const x = i * 3.7 - 300, z = i * -1.3 + 50;
    for (const v of [vnoise(x, z), fbm(x / 9, z / 9), ridged(x / 7, z / 7)]) assert.ok(v >= 0 && v <= 1, `${v}`);
  }
  assert.equal(fbm(12.3, -4.5), fbm(12.3, -4.5));
});

test('peak hill: terrain sits just under every terrace edge and never rises over the north lookout view', () => {
  for (let x = -100; x <= 100; x += 10) {
    const yN = peakHillY(x, -61);
    if (x > -56 && x < -16) continue;
    assert.ok(yN < 15.2 + 0.01, `north rim at ${x}: ${yN}`);
  }
  // the north face falls toward Central: steadily lower, reaching the waterfront land
  let prev = Infinity;
  for (const z of [-100, -250, -450, -700]) {
    const y = peakHillY(0, z);
    assert.ok(y < prev, `north face not falling at z=${z}`);
    prev = y;
  }
  assert.ok(Math.abs(peakHillY(0, -1200) - PEAK_HILL.landY) < 6, 'waterfront land level');
  assert.ok(peakHillY(0, shoreZ(0) - 30) <= PEAK_HILL.seaFloorY + 0.01, 'sea beyond the shore');
  assert.ok(urbanAt(0, -1200, PEAK_HILL.landY) > 0.9 && urbanAt(0, -200, peakHillY(0, -200)) === 0);
});

test('peak hill: the tram line runs in a cut a few metres under the hillside', () => {
  for (const z of [-80, -120, -180, -230]) {
    const rim = peakHillY(PEAK_HILL.gorgeX + 10, z), track = trackY(z);
    assert.ok(rim - track > 2 && rim - track < 12, `cut depth at ${z}: ${rim - track}`);
  }
});

test('peak hill mesh: no triangle inside the play area', () => {
  const g = hillGeometry(), p = g.attributes.position.array, idx = g.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    let cx = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += p[idx[t + k] * 3] / 3; cz += p[idx[t + k] * 3 + 2] / 3; }
    const inside = cx > -100 && cx < 100 && cz > -52 && cz < 70 && !(cx > -55 && cx < -17 && cz < -50);
    assert.ok(!inside, `hill triangle at ${cx.toFixed(1)}, ${cz.toFixed(1)}`);
  }
});

test('peak woods: no tree in play, in the gorge, near an edge, or above the lookout railing', () => {
  const trees = [];
  plantWoods({ add: (x, y, z, s) => trees.push({ x, y, z, s }) });
  assert.ok(trees.length > 1500, `woodland count ${trees.length}`);
  for (const t of trees) {
    const inPlay = t.x > -104 && t.x < 104 && t.z > (Math.abs(t.x) < 17 ? -72 : -60) && t.z < 74;
    assert.ok(!inPlay, `tree in play at ${t.x}, ${t.z}`);
    assert.ok(!(Math.abs(t.x - PEAK_HILL.gorgeX) < 8 && t.z < -54), `tree in gorge at ${t.x}, ${t.z}`);
    if (t.z < -72 && Math.abs(t.x) < PEAK_WOODS.viewHalfW) {
      assert.ok(t.y + 0.8 + 8.2 * t.s <= PEAK_WOODS.viewTopY + 0.01, `tree over the lookout view at ${t.x}, ${t.z}`);
    }
  }
});

test('peak woods: extra share only near the summit, light prototype only away from the play area', () => {
  const trees = [];
  plantWoods({ add: (x, y, z, s, r, t, extra, far) => trees.push({ x, z, extra, far }) });
  const near = trees.filter((t) => !t.far), extra = trees.filter((t) => t.extra);
  assert.ok(near.length > 300 && trees.length - near.length > 1000, 'both prototypes are used');
  assert.ok(extra.length > 300, 'an extra share exists for the top tier');
  for (const t of extra) assert.ok(Math.hypot(t.x, t.z) <= 240.01, 'no extra tree beyond the drop radius');
});

test('peak woods (round 7): emergent trees, an understorey near the walks, and the harbour kept in view', () => {
  const trees = [];
  plantWoods({ add: (x, y, z, s, r, tint, extra, far, tall) => trees.push({ x, y, z, s, tint, extra, tall }) });
  assert.ok(trees.every((t) => Number.isFinite(t.tall) && t.tall >= 0.8 && t.tall <= PEAK_WOODS.tallBy[0] + PEAK_WOODS.tallBy[1] + 1e-9));
  const out = (t) => Math.hypot(Math.max(0, -104 - t.x, t.x - 104), Math.max(0, -60 - t.z, t.z - 74));
  const tall = trees.filter((t) => t.tall >= PEAK_WOODS.tallBy[0]), under = trees.filter((t) => t.s < 0.75);
  assert.ok(tall.length > 0.1 * trees.length && tall.length < 0.3 * trees.length, `emergent share ${tall.length} of ${trees.length}`);
  assert.ok(under.length > 300, `understorey count ${under.length}`);
  for (const t of under) {
    assert.ok(out(t) <= PEAK_WOODS.underReach + 1e-6 && !t.extra, 'the understorey stands near the walks on every tier');
    assert.ok(Math.max(...t.tint) < 0.75 && t.tint[1] > 0.4, 'and in shade');
  }
  // below the north walks no tree stands taller than a plain one: the skyline shows over the crowns
  for (const t of trees) if (t.s >= 0.75 && t.z < -60 && out(t) < PEAK_WOODS.viewKeep) assert.ok(t.tall <= 1.07, `tall tree in the view at ${t.x}, ${t.z}`);
  // the lookout's view cone still holds with the height factor
  for (const t of trees) if (t.z < -72 && Math.abs(t.x) < PEAK_WOODS.viewHalfW) assert.ok(t.y + 0.8 + 8.2 * t.s * t.tall <= PEAK_WOODS.viewTopY + 0.01);
});

test('peak rock: craggy mass stays inside its footprint and covers the toe collider height', () => {
  const [x0, x1, z0, z1, baseY] = [-18, -8, -56, -28, 16];
  const g = craggyMass(x0, x1, z0, z1, baseY, 23, 3), p = g.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    assert.ok(p[i] >= x0 - 1e-6 && p[i] <= x1 + 1e-6 && p[i + 2] >= z0 - 1e-6 && p[i + 2] <= z1 + 1e-6);
  }
  for (let x = x0 + 2; x <= x1 - 2; x += 1) for (let z = z0 + 2; z <= z1 - 2; z += 2) {
    assert.ok(craggyY(x0, x1, z0, z1, baseY, 23, 3, x, z) > baseY + 3.6, `rock below the apron at ${x}, ${z}`);
  }
  const walls = gorgeWalls();
  assert.equal(walls.length, 2);
  for (const w of walls) {
    const q = w.attributes.position.array;
    for (let i = 0; i < q.length; i += 3) assert.ok(Math.abs(q[i] - PEAK_HILL.gorgeX) >= 3.4, 'gorge wall over the track');
  }
});

test('peak woods (round 7): only the closest few near trees are built, the rest stay strip trees', async () => {
  const { plantWoods, plantNear, nearCount } = await import('../src/peak_woods.js');
  const { PEAK_WOODS: W } = await import('../src/peak_hill_config.js');
  assert.equal(nearCount('tablet'), 0); assert.equal(nearCount('low'), 0); assert.equal(nearCount('high'), W.nearMax);
  assert.ok(W.nearMax <= 24, 'each built tree costs about 8,000 drawn triangles a frame');
  const plain = { n: 0, add() { this.n++; } };
  plantWoods(plain);
  const w = { near: [], n: 0, add() { this.n++; } };
  plantWoods(w);
  assert.ok(w.near.length > W.nearMax);
  const built = [], flora = { add: (kind) => built.push(kind) };
  assert.equal(plantNear(flora, w.near, W.nearMax), W.nearMax);
  assert.equal(built.filter((k) => k === 'broad').length, W.nearMax);
  assert.equal(w.n + W.nearMax, plain.n, 'every tree not built is still a strip tree');
  const w0 = { near: [], n: 0, add() { this.n++; } };
  plantWoods(w0); plantNear({ add() { throw new Error('built on a light tier'); } }, w0.near, 0);
  assert.equal(w0.n, plain.n, 'the lighter tiers keep the whole strip');
});
