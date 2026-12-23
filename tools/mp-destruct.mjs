// The "destruct" scenario of tools/mp-test.mjs: in a 2-human team match, the host shoots a window until
// it shatters and a solid light prop (a crate, or the first such kind the map has: SOLID) until it breaks (real rounds through src/ballistics.js); both pages must agree on
// the destroyed set (src/destruct.js, the 'dx' message). Then a third player joins mid-match and must get the
// full set; a rematch must reset every page to an intact map.
import { waitFor, sleep, CLICK, SETSEL } from './mp-lib.mjs';
import { ROCKET } from './rocket-page.mjs';

// page-side: aim real rounds of the AR at breakable object `kind` until it reaches its top level
export const SHOOT = (kind) => `(() => {
  const g = __game, d = g.destruct, ph = g.physics, def = g.arsenal.states.ar.def;
  const objs = d.defs.map((o, i) => [o, i]).filter(([o]) => o.kind === '${kind}');
  for (const [o, i] of objs) {
    if (d.state.level[i] === d.state.maxLevel(i)) continue;
    const b = o.box, c = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const reach = 0.9 + Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2, ox = c[0] + ax * reach, oz = c[2] + az * reach;
      if (!ph.boxFree(ox - 0.05, c[1] - 0.05, oz - 0.05, 0.05, 0.1)) continue;
      const hit = {};
      if (o.collider && !(ph.raycast(ox, c[1], oz, -ax, 0, -az, reach + 0.5, hit) && hit.solid === o.collider)) continue;
      if (!o.collider && ph.raycast(ox, c[1], oz, -ax, 0, -az, reach - 0.02, hit)) continue;
      for (let n = 0; n < 12 && d.state.level[i] < d.state.maxLevel(i); n++) {
        g.ballistics.fire({ origin: { x: ox, y: c[1] + (n % 3) * 0.05, z: oz }, dir: { x: -ax, y: 0, z: -az }, def, owner: g.net.me, tracer: false });
        for (let k = 0; k < 8; k++) g.ballistics.update(1 / 120);
      }
      if (d.state.level[i] === d.state.maxLevel(i)) return i;
    }
  }
  return -1;
})()`;
const SNAP = '__game.destruct.snapshot().join(",")';
// building damage marks (src/damage.js): the host's set, as every page holds it
// a rocket straight down onto bare static ground near the host (no destructible object in or under the blast:
// a rocket that broke a sign after the set was taken made the late joiner's set differ); 1 fired, 0 no spot
const ROCKET_DOWN = `(() => { const g = __game, d = g.destruct, def = g.arsenal.states.bazooka.def, p = g.camera.position, V = p.constructor;
  const clear = (x, y, z, r) => !d.defs.some((o, i) => !d.state.level[i] && o.box && x + r > o.box.minX && x - r < o.box.maxX && z + r > o.box.minZ && z - r < o.box.maxZ && y + r > o.box.minY && y - r < o.box.maxY);
  for (const rad of [3, 5, 8, 12]) for (let a = 0; a < 8; a++) {
    const dx = Math.round(rad * Math.cos(a * Math.PI / 4)), dz = Math.round(rad * Math.sin(a * Math.PI / 4));
    const top = p.y + def.arm + 3, hit = {};
    if (!g.physics.los(p.x, p.y, p.z, p.x + dx, top, p.z + dz) || !g.physics.raycast(p.x + dx, top, p.z + dz, 0, -1, 0, def.arm + 8, hit)) continue;
    if (d.byCollider.has(hit.solid) || d.defs.some((o) => o.collider === hit.solid)) continue;
    if (!clear(p.x + dx, top - hit.t, p.z + dz, def.radius || 4)) continue;
    g.spawnProjectile('rocket', new V(p.x + dx, top, p.z + dz), new V(0, -def.speed, 0), def, g.myId); return 1;
  }
  return 0; })()`;
const MARKS = '(__game.destruct.marks ? JSON.stringify(__game.destruct.marks.store.list.map((r) => [r.x, r.y, r.z, r.f, r.c, r.k, r.r, r.seed])) : "none")';
// the solid light props the scenario shoots: the first kind the map has with a collider (school has no crates)
const SOLID = ['crate', 'pallet', 'bin', 'tyreStack', 'smallTable', 'sign'];
// the heavy kinds the map registers (src/destruct_heavy.js marks them; pinned ones never break), in def order
const HEAVY_KINDS = `JSON.stringify([...new Set(__game.destruct.defs.filter((o) => o.heavy && !o.pinned && o.kind !== 'wreck').map((o) => o.kind))])`;
const HAS_CAR = `__game.destruct.defs.some((o) => o.kind === 'wreck')`;
const SOLID_KIND = `(() => { const d = __game.destruct; for (const k of ${JSON.stringify(SOLID)}) if (d.defs.some((o) => o.kind === k && o.collider && !o.heavy)) return k; return ''; })()`;
// page-side: every triangle range and every collapsed vertex any object saved is as built again (the index
// values / vertex positions an object saved when it first broke are what the reset restores); the number of
// objects that are not, as 'kind#id' (empty when all are whole)
export const NOT_INTACT = `(() => {
  const d = __game.destruct, out = [];
  const same = (arr, at, sv) => { for (let j = 0; j < sv.length; j++) if (arr[at + j] !== sv[j]) return false; return true; };
  d.defs.forEach((o, i) => {
    const ms = [o.merged, ...(o.extra || [])];
    let ok = true;
    ms.forEach((m, k) => {
      const sv = k === 0 ? o.saved : o.savedExtra && o.savedExtra[k - 1];
      if (m && m.geo && sv) ok = ok && same(m.indexed ? m.geo.index.array : m.geo.attributes.position.array, m.at * (m.indexed ? 1 : 3), sv);
    });
    const pm = d._propMesh(o);
    if (o.range && o.saved && pm) ok = ok && same(o.range[2] ? pm.geometry.index.array : pm.geometry.attributes.position.array, o.range[0] * (o.range[2] ? 1 : 3), o.saved);
    for (const key in o.shade || {}) {
      const geo = key === 'r' ? pm && pm.geometry : ms[+key.slice(1)] && ms[+key.slice(1)].geo, rec = o.shade[key], a = geo && geo.attributes.position.array;
      if (a) for (let j = 0; j < rec.ids.length && ok; j++) for (let c = 0; c < 3; c++) if (a[rec.ids[j] * 3 + c] !== rec.xyz[j * 3 + c]) ok = false;
    }
    if (!ok) out.push(o.kind + '#' + i);
  });
  return out.join(' ');
})()`;

export async function runDestruct(t) {
  const H = await t.player('D1'), A = await t.player('D2');
  const room = await t.hostLobby(H, 'Host', 4);
  await H.ev(SETSEL('lobbyMap', t.O.map));
  t.check(await t.joinLobby(A, 'Ann', room), 'destruct: Ann joined');
  await waitFor(H, '__game.lobby.members.length === 2 && __game.lobby.members.every((m) => m.ver)', 8000);
  await A.ev(CLICK('lobbyReady'));
  await sleep(600);
  for (const b of [H, A]) await b.ev('(__mt.auto = false, 1)');
  t.check((await H.ev(CLICK('lobbyStart'))) === 'ok', 'destruct: host presses Start');
  for (const b of [H, A]) {
    t.check(await waitFor(b, "__game.state === 'live' && __game.mode === 'tdm'", 40000), `destruct: ${b.name} in the match`);
    const cdOk = await waitFor(b, '!!(__game.tdm && !__game.tdm.counting)', 20000);
    t.check(cdOk, `destruct: ${b.name} past start countdown`);
    if (!cdOk) throw new Error(`destruct: ${b.name} team start countdown did not end`);
  }
  const map = await H.ev('__game.mapKey || __game.settings.map');
  t.info(`map ${map}: ${await H.ev("JSON.stringify(__game.destruct.defs.reduce((a, o) => (a[o.kind] = (a[o.kind] || 0) + 1, a), {}))")}`);
  await sleep(1500);
  const solid = await H.ev(SOLID_KIND);
  const pane = await H.ev(SHOOT('glass')), crate = solid ? await H.ev(SHOOT(solid)) : -1;
  t.check(pane >= 0, `destruct: host shattered window #${pane}`);
  if (!solid) t.info(`SKIP destruct: no solid light prop (${SOLID.join(', ')}) on ${map}: the solid-prop checks are not run`);
  else t.check(crate >= 0, `destruct: host broke ${solid} #${crate}`);
  const want = await H.ev(SNAP);
  t.check(await waitFor(A, `${SNAP} === ${JSON.stringify(want)}`, 5000), `destruct: Ann has the same destroyed set as the host: ${want} / ${await A.ev(SNAP)}`);
  if (solid) {
    const gone = await A.ev(`(() => { const d = __game.destruct.defs[${crate}]; return !!d && !__game.physics.solids.includes(d.collider); })()`);
    t.check(gone, `destruct: the broken ${solid} left the collision world on Ann`);
    // Ann shoots one too: her report reaches the host
    const crate2 = await A.ev(SHOOT(solid));
    const want2 = await A.ev(SNAP);
    t.check(crate2 >= 0 && (await waitFor(H, `${SNAP} === ${JSON.stringify(want2)}`, 5000)), `destruct: Ann's ${solid} #${crate2} reached the host: ${want2}`);
  } else {
    // Ann still reports something: a second window
    const pane2 = await A.ev(SHOOT('glass')), want2 = await A.ev(SNAP);
    t.check(pane2 >= 0 && (await waitFor(H, `${SNAP} === ${JSON.stringify(want2)}`, 5000)), `destruct: Ann's window #${pane2} reached the host: ${want2}`);
  }
  // the host's rockets (src/destruct_heavy.js): a heavy prop breaks, a car is wrecked and charred, on Ann too.
  // A map that registers no heavy prop (Central: none by design, heavy props are on four maps) skips those
  // checks by name; a map that has some but none the rocket can reach fails with the kinds it has.
  const kinds = JSON.parse(await H.ev(HEAVY_KINDS)), hasCar = await H.ev(HAS_CAR);
  let heavy = -1;
  for (const kind of kinds) if (heavy < 0) heavy = await H.ev(ROCKET(kind)); // the first heavy kind with a clear spot
  const car = hasCar ? await H.ev(ROCKET('wreck')) : -1;
  if (!kinds.length) t.info(`SKIP destruct: ${map} registers no unpinned heavy prop: the heavy-prop checks are not run`);
  else t.check(heavy >= 0 && (await waitFor(H, `__game.destruct.state.level[${heavy}] === 1`, 5000)),
    heavy >= 0 ? `destruct: host's rocket broke heavy prop #${heavy}` : `destruct: no heavy prop on ${map} has a clear rocket spot (kinds: ${kinds.join(', ')})`);
  if (car >= 0) t.check(await waitFor(H, `__game.destruct.state.level[${car}] === 1`, 5000), `destruct: host's rocket wrecked car #${car}`);
  else t.info(hasCar ? 'no car with a clear spot on this map' : `no rocket-wreckable car on ${map}`);
  // the rockets left building damage marks (a map with no heavy prop or car to aim at gets one rocket straight
  // down onto open ground beside the host); the set is taken after every rocket has landed
  await sleep(300);
  if ((await H.ev(MARKS)) === '[]') t.check((await H.ev(ROCKET_DOWN)) === 1, `destruct: host fired a rocket onto open ground on ${map}`);
  t.check(await waitFor(H, `${MARKS} !== '[]'`, 5000), `destruct: host's rockets left building damage marks`);
  await sleep(1500); // stragglers: the blast's own marks and breaks are sent in batches
  const want3 = await H.ev(SNAP);
  t.check(await waitFor(A, `${SNAP} === ${JSON.stringify(want3)}`, 5000), `destruct: Ann has the rocket damage too: ${await A.ev(SNAP)}`);
  const marks = await H.ev(MARKS), nMarks = marks === 'none' ? 0 : JSON.parse(marks).length;
  t.check(await waitFor(A, `${MARKS} === ${JSON.stringify(marks)}`, 5000), `destruct: Ann has the same building damage marks (${nMarks})`);
  const charred = (b) => (car < 0 ? true : b.ev(`__game.destruct.defs[${car}].car.char > 0`));
  const heavyGone = (b) => (heavy < 0 ? true : b.ev(`(() => { const d = __game.destruct.defs[${heavy}]; return !!d && !__game.physics.solids.includes(d.collider); })()`));
  t.check((await heavyGone(A)) && (await charred(A)), `destruct: on Ann ${heavy < 0 ? 'no heavy prop was broken' : 'the heavy prop left the collision world'} and ${car < 0 ? 'no car was wrecked' : 'the car is charred'}`);
  // a late joiner gets the full set
  const J = await t.player('D3');
  t.check(await t.joinLobby(J, 'Late', room), 'destruct: late joiner joined');
  t.check(await waitFor(J, "__game.state === 'live' && __game.mode === 'tdm'", 40000), 'destruct: late joiner in the match');
  t.check(await waitFor(J, `${SNAP} === ${JSON.stringify(want3)}`, 8000), `destruct: late joiner has the full set: ${await J.ev(SNAP)}`);
  t.check((await waitFor(J, heavy < 0 ? 'true' : `!__game.physics.solids.includes(__game.destruct.defs[${heavy}].collider)`, 8000)) && (await charred(J)),
    `destruct: late joiner: ${heavy < 0 ? 'no heavy prop broken' : 'heavy prop gone'}, ${car < 0 ? 'no car wrecked' : 'car charred'}`);
  t.check(await waitFor(J, `${MARKS} === ${JSON.stringify(marks)}`, 8000), `destruct: late joiner has the building damage marks (${nMarks})`);
  await J.ev('(__mt.auto = false, 1)');
  const epoch = await H.ev('__game.destruct.epoch');
  // Expire the real host clock, then use the ordinary end-screen Rematch button.
  await H.ev('__game.tdm.t0 -= __game.tdm.dur; __game._tdmCheckEnd(); 1');
  for (const b of [H,A,J]) t.check(await waitFor(b, "__game.state === 'matchEnd'", 8000), 'destruct: end screen on ' + b.name);
  t.check((await H.ev(CLICK('tmRematch'))) === 'ok', 'destruct: host requests rematch');
  for (const b of [H,A,J]) {
    const restored = `__game.state === 'live' && __game.destruct.epoch > ${epoch} && !__game.destruct.snapshot().length &&
      (${crate} < 0 || __game.physics.solids.includes(__game.destruct.defs[${crate}].collider)) && !__game.destruct.fx.panes.count && !__game.destruct.fx.rubble.count &&
      (${heavy} < 0 || __game.physics.solids.includes(__game.destruct.defs[${heavy}].collider)) && (${car} < 0 || __game.destruct.defs[${car}].car.char === 0)`;
    t.check(await waitFor(b, restored, 30000), 'destruct: fresh epoch, intact glass, props and cars on ' + b.name);
    t.check(await waitFor(b, `${MARKS} === '[]'`, 5000), 'destruct: no building damage marks after the rematch on ' + b.name);
    const bad = await b.ev(NOT_INTACT);
    t.check(bad === '', `destruct: every broken object's triangles and vertices as built on ${b.name}${bad ? ': ' + bad.split(' ').slice(0, 8).join(' ') : ''}`);
  }
  for (const b of [H, A, J]) { t.check(!b.errors.length, `destruct: ${b.name} no console errors (${b.errors.slice(0, 2).join(' | ')})`); t.close(b); }
}
