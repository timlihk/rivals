// The spy drone's grenade: the reducer's one drop per flight, the release, the wire flag, the
// receiver's checks on a remote drop and on a drone-grenade hit, the drop aid, the bot rule and the HUD hint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRONE } from '../src/config_specials.js';
import { DRONE_BOMB as B, DRONE_BOMB_ID } from '../src/config_dronebomb.js';
import { GRENADE } from '../src/config.js';
import { CONTACT } from '../src/config_contacts.js';
const GRENADE_R = CONTACT.grenadeRadius;
import { createDrone, droneStep } from '../src/special_drone.js';
import { bombHitOk, bombStep, copyBomb, dropRefusal, droneBlastShare, fallTime, freshBomb, landingPoint, MAX_DROP_SPEED, releasePoint } from '../src/special_drone_bomb.js';
import { decodeDrone, encodeDrone } from '../src/special_net.js';
import { acceptDrop, bombHint, bombHit, flushDrop, noteFlight, remoteCarries, tagBomb } from '../src/dronebomb_play.js';
import { botDropWanted, botLeanStick } from '../src/dronebomb_bot.js';
import { cleanMsg, maxDamage } from '../src/net_validate.js';
import { weaponTag } from '../src/hud_team_format.js';
import { DRONE_BOMB_TEXT } from '../src/dronebomb_text.js';

const pilot = { x: 0, y: 0, z: 0 }, eye = { x: 0, y: 1.6, z: 0 };
const base = { pilot, eye, lookYaw: 0, lookPitch: 0, floorY: 0 };

function flying() {
  let s = droneStep(null, { ...base, deploy: true }, 1 / 60);
  for (let i = 0; i < 40; i++) s = droneStep(s, base, 1 / 60);
  assert.equal(s.phase, 'flying');
  return s;
}

test('a new drone carries one grenade; the HUD shows it', () => {
  const d = createDrone();
  assert.equal(d.bomb.left, B.perFlight);
  assert.equal(flying().hud.bomb, 1);
});

test('the drop leaves from under the drone with its velocity and a small downward push, once per flight', () => {
  let s = flying();
  s = { ...s, vel: { x: 6, y: 0, z: -2 } };
  const a = droneStep(s, { ...base, drop: true }, 1 / 60);
  const e = a.events.find((x) => x.type === 'drop');
  assert.ok(e, 'a drop event');
  assert.ok(Math.abs(e.y - (a.pos.y - B.dropDown)) < 0.2, 'from under the drone');
  assert.ok(e.vx > 4 && e.vz < -1, 'forward flight carries it forward');
  assert.ok(e.vy < -B.push + 0.5, 'pushed down');
  assert.equal(a.bomb.left, 0);
  assert.equal(a.hud.bomb, 0);
  const b = droneStep(a, { ...base, drop: true }, 1 / 60);
  assert.ok(!b.events.some((x) => x.type === 'drop'), 'a second drop on the same flight does nothing');
});

test('no drop on the launch frame, while deploying, in a dive or with the drone stowed; a new flight brings a new grenade', () => {
  const first = droneStep(null, { ...base, deploy: true, drop: true }, 1 / 60);
  assert.ok(!first.events.some((x) => x.type === 'drop'));
  const deploying = droneStep(first, { ...base, drop: true }, 1 / 60);
  assert.equal(deploying.phase, 'deploying');
  assert.ok(!deploying.events.some((x) => x.type === 'drop'));
  const diving = droneStep(flying(), { ...base, dive: true }, 1 / 60);
  assert.equal(diving.phase, 'diving');
  assert.ok(!droneStep(diving, { ...base, drop: true }, 1 / 60).events.some((x) => x.type === 'drop'));
  const idle = createDrone();
  assert.ok(!droneStep(idle, { ...base, drop: true }, 1 / 60).events.some((x) => x.type === 'drop'));
  // drop, recall, wait out the cooldown, launch again: one more grenade
  let s = droneStep(flying(), { ...base, drop: true }, 1 / 60);
  s = droneStep(s, { ...base, recall: true }, 1 / 60);
  for (let i = 0; i < 120; i++) s = droneStep(s, base, 1 / 60);
  s = droneStep(s, { ...base, deploy: true }, 1 / 60);
  assert.equal(s.bomb.left, 1);
});

test('the release point never goes into what the drone sits on', () => {
  const floor = (x, y, z, r, dx, dy, dz, dist) => ({ t: 0.05, nx: 0, ny: 1, nz: 0 }); // a surface 5 cm under
  const p = releasePoint({ x: 1, y: 2, z: 3 }, floor);
  assert.ok(p.y <= 2 && p.y >= 2 - 0.05, 'stops short of the surface');
  assert.equal(releasePoint({ x: 1, y: 2, z: 3 }, () => null).y, 2 - B.dropDown);
  let asked = 0;
  releasePoint({ x: 1, y: 2, z: 3 }, (x, y, z, r) => { asked = r; return null; });
  assert.ok(asked >= GRENADE_R + B.hullPad - 1e-9, 'swept with the radius the grenade meets the grown hull with');
  assert.deepEqual(copyBomb({ left: 9 }), { left: B.perFlight });
  assert.deepEqual(copyBomb(null), freshBomb());
  const out = bombStep({ left: 1 }, true, false, { x: 0, y: 5, z: 0 }, { x: 0, y: 0, z: 0 }, null);
  assert.equal(out.event, null, 'not ready: no drop');
});

test('the drone record carries whether the grenade is still on (late joiners); a bad flag rejects the record', () => {
  const s = flying();
  assert.equal(decodeDrone(encodeDrone(s)).bomb, true);
  const dropped = droneStep(s, { ...base, drop: true }, 1 / 60);
  assert.equal(encodeDrone(dropped).g, 0);
  assert.equal(decodeDrone(encodeDrone(dropped)).bomb, false);
  const old = { ...encodeDrone(s) }; delete old.g;
  assert.equal(decodeDrone(old).bomb, true, 'a record from before the grenade');
  assert.equal(decodeDrone({ ...encodeDrone(s), g: 2 }), null);
  assert.equal(decodeDrone({ ...encodeDrone(s), g: '1' }), null);
});

const drop = (o = {}) => ({ p: [0, 9.86, 0], v: [3, -1.5, 0], fuse: GRENADE.fuse, held: 0, ...o });
const ok = (o = {}) => ({ phase: 'flying', age: 0.05, pose: { x: 0, y: 10, z: 0 }, flight: 2, lastFlight: 1, sinceLast: 30, msg: drop(), ...o });

test('a remote drop is taken only from a flying drone, once a flight, near its pose, with a full fuse', () => {
  assert.equal(dropRefusal(ok()), '');
  assert.equal(dropRefusal(ok({ phase: 'deploying' })), '');
  assert.equal(dropRefusal(ok({ phase: 'diving' })), 'diving');
  assert.equal(dropRefusal(ok({ phase: null })), 'noDrone');
  assert.equal(dropRefusal(ok({ phase: 'idle' })), 'noDrone');
  assert.equal(dropRefusal(ok({ age: B.stateAge + 0.1 })), 'stale');
  assert.equal(dropRefusal(ok({ lastFlight: 2 })), 'second');
  assert.equal(dropRefusal(ok({ sinceLast: B.dropGap - 0.1 })), 'second');
  assert.equal(dropRefusal(ok({ msg: drop({ held: 1 }) })), 'held');
  assert.equal(dropRefusal(ok({ msg: drop({ fuse: 0.4 }) })), 'fuse', 'no air burst by a short fuse');
  assert.equal(dropRefusal(ok({ msg: drop({ fuse: undefined }) })), 'fuse');
  assert.equal(dropRefusal(ok({ pose: null })), 'noPose');
  assert.equal(dropRefusal(ok({ msg: drop({ p: [B.originSlack + 1, 10, 0] }) })), 'origin');
  assert.equal(dropRefusal(ok({ msg: drop({ v: [MAX_DROP_SPEED + 1, 0, 0] }) })), 'speed');
});

test('a drone-grenade hit lands only near an accepted burst, soon after it', () => {
  const boom = { x: 0, y: 0, z: 0 };
  assert.equal(bombHitOk(boom, 0.1, { x: 3, y: 1, z: 0 }), true);
  assert.equal(bombHitOk(boom, 0.1, { x: GRENADE.radius + B.hitSlack + 0.5, y: 0, z: 0 }), false);
  assert.equal(bombHitOk(boom, B.hitWindow + 0.1, { x: 1, y: 0, z: 0 }), false);
  assert.equal(bombHitOk(null, 0.1, { x: 1, y: 0, z: 0 }), false);
  assert.equal(droneBlastShare(0), 1);
  assert.equal(droneBlastShare(GRENADE.radius), 0);
});

test('the wire: dr is a bit on nade; dronebomb hits are capped at the frag and may carry pressure', () => {
  const nade = { t: 'nade', p: [0, 5, 0], v: [0, -1, 0], id: 3, s: 2, ts: 1, fuse: GRENADE.fuse, held: 0, dr: 1 };
  assert.equal(cleanMsg(nade).dr, 1);
  assert.equal(cleanMsg({ ...nade, dr: 7 }), null, 'a bad flag refuses the message');
  assert.ok(Math.abs(maxDamage(DRONE_BOMB_ID) - maxDamage('grenade')) < 1e-9);
  const hit = { t: 'hit', v: 2, s: 3, l: 1, dmg: 50, w: DRONE_BOMB_ID, x: 0, z: 0, ts: 1, pressure: 0.5 };
  assert.ok(cleanMsg(hit), 'a frag-style hit with pressure');
  assert.equal(weaponTag(DRONE_BOMB_ID, {}), 'DRONE BOMB');
  assert.equal(weaponTag('grenade', {}), 'GRENADE');
});

function fakeSp(time = 10) {
  const remote = new Map(), poses = new Map(), list = [];
  const g = { time, roster: { get: (id) => list.find((c) => c.id === id), list } };
  return { g, remote, _poses: poses, _bombs: null, dronePose: () => null };
}

test('receiver: flights are counted from the state stream; one accepted drop per flight; the copy no longer carries', () => {
  const sp = fakeSp();
  const rec = { sd: null, at: 10 };
  sp.remote.set(5, rec);
  rec.sd = { phase: 'flying', bomb: true, pos: { x: 0, y: 10, z: 0 } }; noteFlight(rec, false);
  sp._poses.set(5, { x: 0, y: 10, z: 0 });
  assert.equal(rec.flight, 1);
  assert.equal(remoteCarries(sp, 5, rec), true);
  assert.equal(acceptDrop(sp, drop(), 5), true);
  assert.equal(remoteCarries(sp, 5, rec), false, 'the dropped grenade no longer hangs under it');
  sp.g.time = 20;
  assert.equal(acceptDrop(sp, drop(), 5), false, 'a second drop on the same flight is refused');
  noteFlight(rec, true);
  assert.equal(rec.flight, 1, 'a continuing record is the same flight');
  rec.sd = null; noteFlight(rec, true);
  rec.sd = { phase: 'flying', bomb: true }; noteFlight(rec, false);
  rec.at = 20;
  assert.equal(rec.flight, 2);
  assert.equal(acceptDrop(sp, drop(), 5), true, 'a new flight brings a new grenade');
  assert.equal(acceptDrop(sp, drop(), 9), false, 'no drone known for that shooter');
});

test('receiver: a dronebomb hit needs the accepted copy to have gone off near the victim', () => {
  const sp = fakeSp();
  sp.g.roster.list.push({ id: 1, ent: { body: { x: 2, y: 0, z: 0, h: 1.8 } } });
  const rec = { sd: { phase: 'flying', bomb: true }, at: 10, flight: 1 };
  sp.remote.set(5, rec); sp._poses.set(5, { x: 0, y: 10, z: 0 });
  const hit = { s: 5, v: 1, w: DRONE_BOMB_ID };
  assert.equal(bombHit(sp, hit), false, 'no accepted drop');
  assert.equal(acceptDrop(sp, drop(), 5), true);
  assert.equal(bombHit(sp, hit), false, 'not gone off yet');
  const n = { owner: 5 };
  tagBomb({ ...sp, g: { ...sp.g, fx: { contacts: {} } }, _bombs: sp._bombs, remote: sp.remote }, n, false);
  assert.equal(n.tag, DRONE_BOMB_ID);
  // the copy's burst hook records where it went off (shares sp._bombs through the memo map)
  sp._bombs.get(5).boom = { x: 0, y: 0.5, z: 0 }; sp._bombs.get(5).boomAt = 10;
  assert.equal(bombHit(sp, hit), true);
  assert.equal(bombHit(sp, hit), false, 'one hit per victim per burst (the hit budget does not price this weapon)');
  sp._bombs.get(5).hit.clear();
  sp.g.roster.list[0].ent.body.x = 30;
  assert.equal(bombHit(sp, hit), false, 'too far from the burst');
});

test('the drop aid predicts where it lands; out of reach no marker', () => {
  const t = fallTime(10, 0, GRENADE.gravity);
  assert.ok(Math.abs(t - Math.sqrt(20 / GRENADE.gravity)) < 1e-9);
  const at = landingPoint({ x: 0, y: 10, z: 0 }, { x: 5, y: 0, z: 0 }, () => 0);
  assert.ok(Math.abs(at.x - 5 * t) < 1e-9 && at.y === 0);
  assert.equal(landingPoint({ x: 0, y: 500, z: 0 }, { x: 0, y: 0, z: 0 }, () => 0), null);
  // the second pass uses the floor under the first guess (a roof ahead)
  const roof = landingPoint({ x: 0, y: 10, z: 0 }, { x: 5, y: 0, z: 0 }, (x) => (x > 2 ? 4 : 0));
  assert.equal(roof.y, 4);
});

test('bots drop only on a seen, still or bunched target under them, and only on a coin toss', () => {
  const yes = { carry: true, seen: true, still: true, bunched: false, height: 4, miss: 1, safe: true, roll: 0 };
  assert.equal(botDropWanted(yes), true);
  assert.equal(botDropWanted({ ...yes, roll: B.botChance }), false, 'not a sure thing');
  assert.equal(botDropWanted({ ...yes, still: false }), false, 'a moving lone target');
  assert.equal(botDropWanted({ ...yes, still: false, bunched: true }), true, 'a moving bunch');
  assert.equal(botDropWanted({ ...yes, carry: false }), false);
  assert.equal(botDropWanted({ ...yes, seen: false }), false);
  assert.equal(botDropWanted({ ...yes, miss: B.botAim + 0.1 }), false);
  assert.equal(botDropWanted({ ...yes, height: 0.5 }), false);
  assert.equal(botDropWanted({ ...yes, safe: false }), false, 'a team-mate in the radius');
  assert.equal(botLeanStick(20, 0), 1);
  assert.ok(botLeanStick(0, 5) < 0, 'brakes when it is over the target and still moving');
});

test('the HUD hint and both languages', () => {
  assert.equal(bombHint({ bomb: 1 }, false), 'G BOMB ×1');
  assert.equal(bombHint({ bomb: 1 }, true), 'BOMB ×1');
  assert.equal(bombHint({ bomb: 0 }, false), 'NO BOMB');
  assert.equal(bombHint(null, false), '');
  assert.deepEqual(Object.keys(DRONE_BOMB_TEXT.zh).sort(), Object.keys(DRONE_BOMB_TEXT.en).sort());
  assert.ok(DRONE.maxAlt <= 14 && fallTime(DRONE.maxAlt, -B.push, GRENADE.gravity) < GRENADE.fuse,
    'from the ceiling the grenade lands before it goes off');
});

test('the grenade world returns a hull box whose grown face reaches the grenade (asked wide enough)', () => {
  const asked = [];
  const box = { minX: 0, maxX: 1, minY: 5, maxY: 5, minZ: 0, maxZ: 1 };
  const hull = { boxesIn(x0, z0, x1, z1, out) { asked.push([x0, z0, x1, z1]); const hit = x0 <= box.maxX && x1 >= box.minX && z0 <= box.maxZ && z1 >= box.minZ; if (hit) out[0] = box; return hit ? 1 : 0; } };
  const base = { near: () => [], solids: [], count: 0, version: 1 };
  const sp = { g: { droneHull: hull, fx: { contacts: base } }, _bombs: new Map(), remote: new Map() };
  const n = { owner: 0 };
  tagBomb(sp, n, false);
  const r = 0.06, x = box.maxX + B.hullPad + r - 0.01; // just touching the grown face, outside the plain query reach
  const got = n.contacts.near({ x, y: 5.1, z: 0.5 }, r, 0, 0);
  assert.equal(got.length, 1);
  assert.ok(got[0].maxX >= box.maxX + B.hullPad - 1e-9, 'the box comes back grown');
});

test('late joiner: a drop that arrives before the drone record waits for it, then is checked like any drop', () => {
  const sp = fakeSp();
  let tries = 0;
  const retry = () => { tries++; return acceptDrop(sp, drop(), 5, retry); };
  assert.equal(acceptDrop(sp, drop(), 5, retry), false, 'no record yet: held back, not flown');
  assert.equal(sp._bombs.get(5).refused, 0, 'not counted as refused');
  assert.equal(sp._bombs.get(5).waiting, 1);
  // the first state with the drone arrives
  const rec = { sd: { phase: 'flying', bomb: false, pos: { x: 0, y: 10, z: 0 } }, at: sp.g.time };
  sp.remote.set(5, rec); sp._poses.set(5, { x: 0, y: 10, z: 0 });
  noteFlight(rec, false);
  flushDrop(sp, 5);
  assert.equal(tries, 1, 'the drop is handled now');
  assert.equal(remoteCarries(sp, 5, rec), false);
  assert.equal(sp._bombs.get(5).flight, rec.flight, 'accepted for this flight');
  flushDrop(sp, 5);
  assert.equal(tries, 1, 'once');
  // too late: a record that comes after pendWait drops the waiting drop
  const sp2 = fakeSp();
  let late = 0;
  acceptDrop(sp2, drop(), 6, () => { late++; });
  sp2.g.time += B.pendWait + 0.1;
  sp2.remote.set(6, { sd: { phase: 'flying' }, at: sp2.g.time }); sp2._poses.set(6, { x: 0, y: 10, z: 0 });
  flushDrop(sp2, 6);
  assert.equal(late, 0);
  // a forged drop still faces every check once the record is there
  const sp3 = fakeSp();
  let res = null;
  const forged = () => { res = acceptDrop(sp3, drop({ p: [B.originSlack + 5, 10, 0] }), 7, forged); };
  acceptDrop(sp3, drop({ p: [B.originSlack + 5, 10, 0] }), 7, forged);
  sp3.remote.set(7, { sd: { phase: 'flying' }, at: sp3.g.time, flight: 1 }); sp3._poses.set(7, { x: 0, y: 10, z: 0 });
  flushDrop(sp3, 7);
  assert.equal(res, false, 'far from the pose: refused after the wait');
});

test('a shooter who leaves loses its drone-grenade memo: rejoining under the same id, its first flight can drop', async () => {
  const { Specials } = await import('../src/specials_play.js');
  const sp = fakeSp();
  sp.slots = new Map();
  const rec = { sd: { phase: 'flying', bomb: true, pos: { x: 0, y: 10, z: 0 } }, at: sp.g.time };
  sp.remote.set(5, rec); sp._poses.set(5, { x: 0, y: 10, z: 0 }); noteFlight(rec, false);
  assert.equal(acceptDrop(sp, drop(), 5), true);
  Specials.prototype.forget.call(sp, 5);
  assert.equal(sp._bombs.has(5), false);
  sp.g.time += B.dropGap + 1;
  const again = { sd: { phase: 'flying', bomb: true, pos: { x: 0, y: 10, z: 0 } }, at: sp.g.time };
  sp.remote.set(5, again); sp._poses.set(5, { x: 0, y: 10, z: 0 }); noteFlight(again, false);
  assert.equal(again.flight, 1);
  assert.equal(acceptDrop(sp, drop(), 5), true, 'flight 1 again, not refused as a second drop');
});
