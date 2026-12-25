// The soldier's animation layers that are plain state machines / springs (no skeleton needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HitReact, hitPart } from '../src/soldier_react.js';
import { Handling } from '../src/soldier_handling.js';
import { BodyMotion } from '../src/soldier_body.js';
import { onSoldier, emitSoldier } from '../src/soldier_events.js';
import { noteHit, deathDir, deathInfo, remoteHp, handling } from '../src/soldier_glue.js';
import { HIT_REACT, HANDLING, BODY, HIT_INFO } from '../src/soldier_config.js';

const DT = 1 / 60;

test('hitPart: zone and position give the body part', () => {
  assert.equal(hitPart('head', 0, 1.7), 'head');
  assert.equal(hitPart('body', 0.1, 1.2), 'torso');
  assert.equal(hitPart('limb', null, null), 'torso');
  assert.equal(hitPart('limb', -0.2, 1.3), 'armL');
  assert.equal(hitPart('limb', 0.2, 1.3), 'armR');
  assert.equal(hitPart('limb', -0.1, HIT_REACT.legBelow - 0.1), 'legL');
  assert.equal(hitPart('limb', 0.1, 0.3), 'legR');
});

function peak(part, dx, dz, side, amount, blast, key) {
  const r = new HitReact();
  r.kick(part, dx, dz, side, amount, blast);
  let m = 0;
  for (let i = 0; i < 40; i++) { r.step(DT); if (Math.abs(r[key].x) > Math.abs(m)) m = r[key].x; }
  return m;
}

test('hit reaction: direction decides the sign, damage the size, and it dies away', () => {
  assert.ok(peak('torso', 0, 1, 0, 30, false, 'p') > 0.02, 'shot from the front (travels back): torso rocks back');
  assert.ok(peak('torso', 0, -1, 0, 30, false, 'p') < -0.02, 'shot from behind: pitches forward');
  assert.ok(peak('torso', 1, 0, 0, 30, false, 'r') * peak('torso', -1, 0, 0, 30, false, 'r') < 0, 'left and right differ');
  assert.ok(Math.abs(peak('torso', 0, 1, 0, 60, false, 'p')) > Math.abs(peak('torso', 0, 1, 0, 12, false, 'p')) * 1.3);
  assert.ok(Math.abs(peak('torso', 0, 1, 0, 30, true, 'sz')) > Math.abs(peak('torso', 0, 1, 0, 30, false, 'sz')), 'a blast shoves harder');
  const r = new HitReact();
  r.kick('torso', 0, 1, 0, 200, true);
  for (let i = 0; i < 600; i++) { r.step(DT); assert.ok(Math.abs(r.p.x) <= HIT_REACT.maxAngle + 1e-6); }
  assert.equal(r.active, false, 'back to rest and idle');
  assert.equal(r.gunPitch(), 0);
});

test('hit reaction: zones move different parts', () => {
  assert.ok(Math.abs(peak('head', 0, 1, 0, 30, false, 'hp')) > 0.03);
  assert.equal(peak('torso', 0, 1, 0, 30, false, 'hp'), 0);
  assert.ok(peak('legL', 0, 1, 0, 30, false, 'bL') > 0.02 && peak('legL', 0, 1, 0, 30, false, 'bR') === 0);
  assert.ok(peak('armR', 0, 1, 0, 30, false, 'shR') > 0.02 && peak('armR', 0, 1, 0, 30, false, 'shL') === 0);
  const I = { drop: 0, shiftX: 0, shiftZ: 0, buckleL: 0, buckleR: 0 }, r = new HitReact();
  r.kick('legR', 0, 1, 0, 40, false);
  for (let i = 0; i < 8; i++) r.step(DT);
  r.legs(I);
  assert.ok(I.buckleR > 0 && I.buckleL === 0 && I.drop > 0);
});

test('handling: sprint lowers the weapon, a shot or a reload raises it, reload moves the support hand', () => {
  const h = new Handling();
  h.drawT = 9;
  for (let i = 0; i < 60; i++) h.update(DT, 1, 'rifle');
  assert.ok(h.low > 0.9, 'lowered while sprinting');
  h.fired();
  for (let i = 0; i < 20; i++) h.update(DT, 1, 'rifle');
  assert.ok(h.low < 0.3, 'raised to fire');
  const g = new Handling();
  let mag = 0, pouch = 0;
  for (let i = 0; i <= 120; i++) { g.reload(i / 120, false); g.update(DT, 0, 'rifle'); mag = Math.max(mag, g.wMag); pouch = Math.max(pouch, g.wBody); }
  assert.ok(mag > 0.9 && pouch > 0.9, 'hand goes to the magazine and to the pouch');
  g.reload(-1, false);
  for (let i = 0; i < 90; i++) g.update(DT, 0, 'rifle');
  assert.ok(g.wMag < 0.02 && g.wBody < 0.02 && Math.abs(g.rot[2]) < 0.01, 'back on the weapon');
});

test('handling: draw, throw and knife swing run once and end', () => {
  const h = new Handling();
  h.draw(); h.update(DT, 0, 'rifle');
  assert.ok(h.low > 0.8);
  for (let i = 0; i < 60; i++) h.update(DT, 0, 'rifle');
  assert.ok(h.low < 0.02);
  h.throwNow();
  let w = 0, tw = 0;
  for (let i = 0; i < 60; i++) { h.update(DT, 0, 'rifle'); w = Math.max(w, h.wBody); tw = Math.max(tw, Math.abs(h.twist)); }
  assert.ok(w > 0.8 && tw > 0.05, 'arm leaves the weapon, torso winds');
  assert.ok(h.throwT > HANDLING.throw.time && h.twist === 0);
  h.fired(true);
  let reach = 0;
  for (let i = 0; i < 60; i++) { h.update(DT, 0, 'knife'); reach = Math.min(reach, h.pos[2]); }
  assert.ok(reach < -0.05, 'the blade goes forward');
  assert.ok(Math.abs(h.pos[2]) < 1e-3, 'and comes back');
});

test('body motion: sprint, lean, landing event', () => {
  const b = new BodyMotion();
  for (let i = 0; i < 90; i++) b.update(DT, 0, -(BODY.sprintFrom + 1), 0, 0, true, 0, null); // facing -z, running forward
  assert.ok(b.sprint > 0.9 && b.pitch < -0.02, 'sprinting, leaning forward');
  for (let i = 0; i < 90; i++) b.update(DT, 3, 0, 0, 0, true, 0, null); // strafing right
  assert.ok(b.sprint < 0.1 && Math.abs(b.roll) > 0.005);
  const seen = [], off = onSoldier('land', (root, pos, speed) => seen.push(speed)), root = { position: {} };
  let y = 2, vy = 0;
  for (let i = 0; i < 60 && y > 0; i++) { vy -= 9.81 * DT; y = Math.max(0, y + vy * DT); b.update(DT, 0, 0, 0, y, y <= 0, 0, root); }
  assert.equal(seen.length, 1);
  assert.ok(seen[0] > 3, 'landing speed ' + seen[0]);
  b.update(DT, 0, 0, 0, 0, true, 0, root);
  assert.ok(b.drop > 0, 'knees give on landing');
  off();
});

test('soldier events: subscribe, unsubscribe, unknown type', () => {
  let n = 0;
  const off = onSoldier('footstep', (root, pos, foot) => { n += foot; });
  emitSoldier('footstep', null, null, 2, 1);
  off(); emitSoldier('footstep', null, null, 2, 1);
  assert.equal(n, 2);
  assert.throws(() => onSoldier('nope', () => {}));
});

function fakeBot() {
  const calls = [];
  const bot = {
    yaw: 0, body: { x: 0, y: 0, z: 0, vx: 1, vz: 2, vy: 0, onGround: true }, recoil: 0, current: 'ar', remote: false,
    weapons: { ar: { reloading: false, reloadT: 0, reloadDur: 2, def: {} } },
    game: { time: 10, roster: new Map([['p1', { ent: { body: { x: 10, y: 0, z: 0 } } }]]) },
    model: {
      hit: (...a) => calls.push(['hit', ...a]), fired: () => calls.push(['fired']), reloading: (f) => calls.push(['reload', f]),
      throwNow: () => calls.push(['throw']),
    },
  };
  return { bot, calls };
}

test('glue: a hit remembers where it came from and drives the reaction and the death', () => {
  const { bot, calls } = fakeBot();
  noteHit(bot, 30, 'limb', { x: 0.2, y: 1.3, z: 0 }, 'ar', 'p1');
  const c = calls[0];
  assert.equal(c[1], 'limb');
  assert.ok(Math.abs(c[3] + 1) < 1e-6 && Math.abs(c[4]) < 1e-6, 'the round travels -x (shooter at +x)');
  assert.equal(c[6], false);
  assert.equal(deathDir(bot, null).x, -1);
  const info = deathInfo(bot, 'ar');
  assert.deepEqual([info.vel.x, info.vel.z, info.zone, info.blast], [1, 2, 'limb', false]);
  assert.ok(Math.abs(info.point.y - 1.3) < 1e-9);
  bot.game.time += HIT_INFO.memory + 1;
  assert.equal(deathDir(bot, 'fallback'), 'fallback', 'an old hit is forgotten');
  bot.hitFrom = { x: 0, y: 0, z: 5 };
  noteHit(bot, 80, 'body', null, 'bazooka', null);
  assert.equal(calls[1][6], true, 'explosive: a blast, away from its centre');
  assert.ok(calls[1][4] < -0.99);
  assert.equal(bot.hitFrom, null);
  assert.ok(deathInfo(bot, 'bazooka').from.z === 5);
});

test('glue: puppets react to health lost elsewhere; shots, reloads and throws reach the model once', () => {
  const { bot, calls } = fakeBot();
  bot.hpSeen = 100;
  remoteHp(bot, 70);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][5], 30);
  remoteHp(bot, 70); remoteHp(bot, 100);
  assert.equal(calls.length, 1, 'no reaction without a loss');
  calls.length = 0;
  bot.recoil = 1; handling(bot);
  bot.recoil = 0.8; handling(bot);
  assert.equal(calls.filter((c) => c[0] === 'fired').length, 1);
  bot.weapons.ar.reloading = true; bot.weapons.ar.reloadT = 1; handling(bot);
  assert.equal(calls[calls.length - 1][1], 0.5);
  bot.throwT = 3; handling(bot); handling(bot);
  assert.equal(calls.filter((c) => c[0] === 'throw').length, 1);
  bot.remote = true; handling(bot);
  assert.equal(calls[calls.length - 1][1], -1, 'no reload state is replicated for puppets');
});

test('turning across the yaw seam does not invent lateral acceleration', () => {
  const b = new BodyMotion();
  b.update(DT, 0, 4, Math.PI-.02, 0, true, 0, null);
  b.update(DT, 0, 4, -Math.PI+.02, 0, true, 0, null);
  assert.equal(b.ar, 0);
  assert.equal(b.af, 0);
  assert.ok(b.twist < 0 && b.twist > -.04);
  for(let i=0;i<90;i++) b.update(DT,0,4,-Math.PI+.02,0,true,0,null);
  assert.ok(Math.abs(b.twist)<1e-5);
  b.update(DT,0,4,0,0,true,0,null);
  assert.equal(b.twist,0);
});

test('a shot compresses the stock, recovers, and does not kick a thrown gadget', () => {
  const h = new Handling();
  h.fired(false);
  h.update(DT,0,'long');
  assert.equal(h.kick,0); // the frame the round leaves: barrel still on the aim line (test/soldier_recoil.test.mjs)
  h.update(DT,0,'long');
  assert.ok(h.pos[2] > 0 && h.rot[0] > 0 && h.kick > 0);
  for(let i=0;i<20;i++) h.update(DT,0,'long');
  assert.equal(h.pos[2],0);
  assert.equal(h.kick,0);
  h.fired(false);h.update(DT,0,'gadget');
  assert.equal(h.kick,0);
});
