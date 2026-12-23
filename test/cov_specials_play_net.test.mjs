// Unit tests for src/specials_play_net.js: wire encoding/decoding, hit messages, remote validation, drone damage and state application.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  shrinkNetActive, roundTip, hitMessage, dealtMul, hurtDrone, splashOkFromLastPose,
  dronePose, onNetHit, netFields, readState, sendHit,
} from '../src/specials_play_net.js';
import { DRONE, DRONE_HULL, GRAPPLE, SHRINK, SPECIALS_FX as FX } from '../src/config_specials.js';
import { createDrone } from '../src/special_drone.js';
import { createGrapple } from '../src/special_grapple.js';
import { createShrink } from '../src/special_shrink.js';

function makeSp() {
  const sent = [], hits = [], pops = [], kept = [];
  const player = { id: 1, life: 1, remote: false, body: { x: 0, y: 0, z: 0, h: 1.7 } };
  const bot = { id: 2, life: 3, remote: true, body: { x: 4, y: 0, z: -5, h: 1.7 } };
  const myBot = { id: 3, life: 2, remote: false, body: { x: 2, y: 0, z: -2, h: 1.7 } };
  const rosterMap = new Map([
    [1, { id: 1, ent: player }],
    [2, { id: 2, ent: bot }],
    [3, { id: 3, ent: myBot }],
  ]);
  const slot1 = {
    grapple: createGrapple(),
    drone: createDrone(),
    shrink: createShrink(),
    factors: { dmg: 0.7 },
    beamFrame: -1,
    beamTip: { x: 1.234, y: 2.345, z: 3.456 },
    blastUntil: 0,
    blast: [1, 2, 3],
    beamUntil: 0,
    droneDamage: 0,
  };
  const slot3 = {
    grapple: createGrapple(),
    drone: { ...createDrone(), phase: 'flying', present: true, pos: { x: 5, y: 3, z: -5 } },
    shrink: createShrink(),
    factors: { dmg: 1 },
    beamUntil: 0,
    droneDamage: 0,
  };
  const sp = {
    g: {
      myId: 1,
      time: 20,
      mode: 'duel',
      round: 4,
      player,
      map: { bounds: { minX: -40, maxX: 40, minZ: -30, maxZ: 30 } },
      net: { send: (m) => sent.push(m) },
      netSync: { renderTs: () => 9999 },
      hit: (...a) => hits.push(a),
      roster: {
        get: (id) => rosterMap.get(id) || null,
        isMine: (id) => id === 1 || id === 3,
        hostile: (a, b) => a !== b,
      },
    },
    slots: new Map([[1, slot1], [3, slot3]]),
    remote: new Map(),
    _poses: new Map(),
    _yanked: new Map(),
    _pendingDmg: 0,
    _v: new THREE.Vector3(),
    _id: (e) => e.id,
    slot: (e) => sp.slots.get(e.id),
    _send: (c, dmg, weapon, shooterId, extra) => sendHit(sp, c, dmg, weapon, shooterId, extra),
    _pop: (pos, blast, shrink) => pops.push({ pos: { x: pos.x, y: pos.y, z: pos.z }, blast, shrink }),
    _keepPose: (id, p) => { sp._poses.set(id, { ...p }); kept.push({ id, ...p }); },
    _point: (e) => new THREE.Vector3(e.body.x, e.body.y + 0.85, e.body.z),
    _floor: () => 0,
  };
  return { sp, player, bot, myBot, slot1, slot3, sent, hits, pops, kept };
}

test('shrinkNetActive, roundTip, hitMessage and dealtMul format and scale accurately', () => {
  assert.equal(shrinkNetActive({ phase: 'normal', scale: 1, meter: 0, immuneLeft: 0 }), false);
  assert.equal(shrinkNetActive({ phase: 'small', scale: 1, meter: 0, immuneLeft: 0 }), true);
  assert.equal(shrinkNetActive({ phase: 'normal', scale: 0.95, meter: 0, immuneLeft: 0 }), true);
  assert.equal(shrinkNetActive({ phase: 'normal', scale: 1, meter: 0.2, immuneLeft: 0 }), true);
  assert.equal(shrinkNetActive({ phase: 'normal', scale: 1, meter: 0, immuneLeft: 1 }), true);

  assert.deepEqual(roundTip({ x: 1.236, y: -0.014, z: 5.555 }), [1.24, -0.01, 5.56]);
  assert.deepEqual(hitMessage(2, 1, 3, 18.76, 'grapple', 1.44, -2.66), {
    t: 'hit', v: 2, s: 1, l: 3, dmg: 18.8, w: 'grapple',
    head: false, lethal: false, x: 1.4, z: -2.7,
  });

  const { sp } = makeSp();
  assert.equal(dealtMul(sp, 1), 0.7);
  assert.equal(dealtMul(sp, 99), 1);
});

test('hurtDrone routes remote hits over net and accumulates local player vs owned bot damage', () => {
  const { sp, slot1, slot3, sent } = makeSp();

  // Remote pilot -> sends dk: 1 hit packet with duel round and renderTs
  hurtDrone(sp, 2, 25, 'ar');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].dk, 1);
  assert.equal(sent[0].w, 'ar');
  assert.equal(sent[0].r, 4);
  assert.equal(sent[0].vt, 9999);

  // Local player idle drone ignores damage; flying drone accumulates _pendingDmg
  hurtDrone(sp, 1, 15);
  assert.equal(sp._pendingDmg, 0);
  slot1.drone.phase = 'flying';
  hurtDrone(sp, 1, 15);
  assert.equal(sp._pendingDmg, 15);

  // Owned AI bot flying drone accumulates slot.droneDamage
  hurtDrone(sp, 3, 20);
  assert.equal(slot3.droneDamage, 20);

  // Invalid / non-positive damage ignored
  hurtDrone(sp, 3, 0);
  hurtDrone(sp, 99, 10);
  assert.equal(slot3.droneDamage, 20);
});

test('hurtDrone names the shooter this client owns (an AI bot), else this client', () => {
  const { sp, sent } = makeSp();
  hurtDrone(sp, 2, 18, 'm4a1', 3); // a bot owned here shot the remote pilot's drone
  assert.equal(sent.at(-1).s, 3, 'the bot is the shooter: the pilot checks its hostility and budget');
  assert.equal(sent.at(-1).dk, 1);
  hurtDrone(sp, 2, 18, 'm4a1');
  assert.equal(sent.at(-1).s, 1, 'no shooter given: this client');
  hurtDrone(sp, 2, 18, 'm4a1', 2);
  assert.equal(sent.at(-1).s, 1, 'a shooter this client does not own is never named');
});

test('dronePose and splashOkFromLastPose read local and remote active drone poses', () => {
  const { sp } = makeSp();
  assert.deepEqual(dronePose(sp, 3), { x: 5, y: 3, z: -5 });
  assert.equal(dronePose(sp, 1), null);
  sp.remote.set(2, { sd: { phase: 'flying', pos: { x: 1, y: 2, z: 3 } } });
  assert.deepEqual(dronePose(sp, 2), { x: 1, y: 2, z: 3 });

  sp._poses.set(1, { x: 4, y: 0.85, z: -5 });
  assert.equal(splashOkFromLastPose(sp, { s: 1, v: 2 }), true);
  sp._poses.set(1, { x: 100, y: 0, z: 100 });
  assert.equal(splashOkFromLastPose(sp, { s: 1, v: 2 }), false);
  assert.equal(splashOkFromLastPose(sp, { s: 99, v: 2 }), false);
});

test('onNetHit applies hostile shrink hold and rate-limits grapple stun/damage per life', () => {
  const { sp, player, slot1, hits } = makeSp();

  // Remote victim ignored
  onNetHit(sp, { s: 1, v: 2, w: 'shrink', dmg: 0 });
  assert.equal(hits.length, 0);

  // Hostile shrink extends beamUntil
  onNetHit(sp, { s: 2, v: 1, w: 'shrink', dmg: 0 });
  assert.equal(slot1.beamUntil, sp.g.time + FX.beamHold);

  // Self shrink ignored
  slot1.beamUntil = 0;
  onNetHit(sp, { s: 1, v: 1, w: 'shrink', dmg: 0 });
  assert.equal(slot1.beamUntil, 0);

  // Grapple hit stuns and damages once per cooldown window
  onNetHit(sp, { s: 2, v: 1, w: 'grapple', dmg: 12 });
  assert.equal(player.stunT, GRAPPLE.enemyStun);
  assert.equal(hits.length, 1);

  // Duplicate within cooldown is ignored
  onNetHit(sp, { s: 2, v: 1, w: 'grapple', dmg: 12 });
  assert.equal(hits.length, 1);

  // After cooldown, accepted again
  sp.g.time += GRAPPLE.cooldown + 0.1;
  onNetHit(sp, { s: 2, v: 1, w: 'grapple', dmg: 10 });
  assert.equal(hits.length, 2);
});

test('netFields packs active specials and readState validates remote pose, beam range, blasts and shrink factors', () => {
  const { sp, player, bot, slot1, pops } = makeSp();
  slot1.beamFrame = sp.g.time;
  slot1.blastUntil = sp.g.time + 1;
  slot1.shrink = { ...slot1.shrink, phase: 'small', scale: 0.5, meter: 1 };
  const out = {};
  assert.equal(netFields(sp, player, out), true);
  assert.deepEqual(out.sb, [1.23, 2.35, 3.46]);
  assert.deepEqual(out.se, [1, 2, 3]);
  assert.ok(out.ss);
  assert.equal(netFields(sp, { id: 99 }, {}), false);

  // readState accepts in-range beam, triggers attach/shrink/blast pops, filters drone marks and applies shrink factors
  readState(sp, bot, {
    a: 1, w: 'shrink', x: 4, y: 0, z: -5,
    sg: { phase: 'attached', anchor: { x: 5, y: 2, z: -5 }, length: 3 },
    sb: [4, 1, -5 - (SHRINK.range - 1)],
    sd: { phase: 'flying', pos: { x: 4, y: 2, z: -5 }, marks: [] },
    ss: { phase: 'small', scale: 0.5 },
  });
  assert.ok(sp.remote.get(2).sb);
  assert.ok(sp.remote.get(2).sd);
  assert.ok(bot.shrinkBody < 1);
  assert.equal(pops.length, 2, 'attach pop + shrink transition pop');

  // Out-of-range shrink beam is dropped; blast near drone pops once
  readState(sp, bot, {
    a: 1, w: 'shrink', x: 4, y: 0, z: -5,
    sb: [4, 1, -5 - (SHRINK.range + 50)],
    se: [4, 2, -5],
    sd: { phase: 'flying', pos: { x: 4, y: 2, z: -5 }, marks: [] },
    ss: null,
  });
  assert.equal(sp.remote.get(2).sb, null);
  assert.equal(bot.shrinkBody, 1);
  assert.equal(pops.length, 3, 'drone blast pop');

  // A drone pose outside the map (past bounds + DRONE_HULL.boundsPad, or above floor + maxAlt + poseAltSlack) is
  // refused: the last accepted pose is kept and nothing new is stored for it
  const accepted = sp.remote.get(2).sd;
  const keptBefore = sp._poses.get(2);
  const bounds = sp.g.map.bounds;
  for (const pos of [
    { x: bounds.maxX + DRONE_HULL.boundsPad + 1, y: 2, z: -5 },
    { x: 4, y: DRONE.maxAlt + DRONE.poseAltSlack + 1, z: -5 },
  ]) {
    readState(sp, bot, { a: 0, x: bounds.maxX, y: 0, z: -5, sd: { phase: 'flying', pos, marks: [] } });
    assert.equal(sp.remote.get(2).sd, accepted, `refused pose ${JSON.stringify(pos)} keeps the last accepted one`);
    assert.deepEqual(sp._poses.get(2), keptBefore);
  }
  // inside the padded bounds and at the height limit is still a pose
  const edge = { x: bounds.maxX + DRONE_HULL.boundsPad, y: DRONE.maxAlt + DRONE.poseAltSlack, z: -5 };
  readState(sp, bot, { a: 0, x: bounds.maxX, y: 0, z: -5, sd: { phase: 'flying', pos: edge, marks: [] } });
  assert.deepEqual(sp.remote.get(2).sd.pos, edge);
  assert.deepEqual(sp._poses.get(2), edge);
  // no drone in the message clears the record
  readState(sp, bot, { a: 0, x: 4, y: 0, z: -5 });
  assert.equal(sp.remote.get(2).sd, null);
});
