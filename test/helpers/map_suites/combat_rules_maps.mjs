// Real-map bot side-lob rebound checks (shared map builds via test/maps.test.mjs).
import assert from 'node:assert/strict';
import { Object3D, Vector3 } from 'three';
import { GRENADE } from '../../../src/config.js';
import { Physics } from '../../../src/physics.js';
import { Grenades } from '../../../src/grenades.js';
import { stepBotFrag, throwGrenade } from '../../../src/bot_arms.js';
import { ContactWorld, resetContact } from '../../../src/loose_contact.js';

const bankLanes = {
  pier: [-23, 0, -10.22], bridge: [-30, 0, -6.75], port: [-19.75, 0, -10], town: [-10, 0, -2.5], hkcentral: [-60, 0, 43],
  namwai: [-89, 1.7, 17.094], oceanpark: [82.5, 11.5, 8.8], school: [-44, 12, -29], peak: [-54, 16, -57.8],
};

function fragWorld(mine) {
  const sent = [], pin = [], booms = [];
  const player = {
    life: 2, alive: true, pitch: 0, body: { x: 0, y: 0, z: 0, h: 2, r: 0.3, vx: 0, vy: 0, vz: 0 },
    chest: v => v.set(0, 1, 0), eyePos: v => v.set(0, 1.6, 0), aimDir: v => v.set(0, 0, 1),
  };
  const g = {
    mp: {}, myId: mine ? 1 : 2, player, scene: { remove() {} }, state: 'live', input: { touch: false },
    roster: { isMine: () => mine, dmgMul: () => 1, list: [{ id: 1, kind: 'local', ent: player }] },
    physics: new Physics([]), fx: { contacts: new ContactWorld([]), explosion: p => booms.push(p.toArray()) },
    net: { send: m => sent.push(m) }, netSync: { ffSeconds: () => 0 }, audio: { pin: () => pin.push('pin'), click: () => pin.push('tick'), explosion() {} },
    hit: (id, dmg) => { player.hp = 100 - dmg; }, distTo: () => 0, panTo: () => 0, time: 0, puppet: () => player,
  };
  const sim = g.nades = new Grenades(g);
  sim.spawn = (pos, vel, owner, def, id) => {
    const n = { id: id || 3, owner, pos: pos.clone(), vel: vel.clone(), spin: new Vector3(), mesh: new Object3D(), fuse: GRENADE.fuse, rule: { gravity: 0 } };
    resetContact(n); sim.list.push(n); return n;
  };
  g.spawnGrenade = (...a) => sim.spawn(...a);
  return { g, sim, player, sent, pin, booms };
}

export function registerCombatRulesMaps(test, { MAP_ORDER, get }) {
  for (const mapKey of MAP_ORDER) {
    test(mapKey + ': bot side lob rebounds from the selected map collider during the fuse', () => {
      const { g, sim, player } = fragWorld(true);
      const { physics } = get(mapKey);
      const [x, y, z] = bankLanes[mapKey];
      g.physics = physics;
      g.fx.contacts = new ContactWorld(physics.solids);
      g.audio.bounce = () => {};
      g.noise = () => {};
      Object.assign(player.body, { x, y, z });
      const bot = Object.assign(player, {
        game: g, id: 1, team: -1, grenades: 1,
        eye: v => v.set(x, y + 1.6, z), brain: { peekSide: 1 }, senses: {},
      });
      throwGrenade(bot, x + 12, z);
      const n = bot.heldFrag;
      assert.ok(n.bank && n.bank.z > z);
      const selected = physics.solids.find(c => Math.abs(c.minZ - n.bank.z) < 0.001 &&
        n.bank.x >= c.minX && n.bank.x <= c.maxX && y + 1.6 >= c.minY && y + 1.6 <= c.maxY && !c.bulletPass);
      assert.ok(selected);
      Object.assign(n.rule, { gravity: GRENADE.gravity, bounce: GRENADE.restitution, slide: GRENADE.friction });
      for (let i = 0; i < 35; i++) { sim.update(1 / 60); stepBotFrag(bot); }
      assert.equal(n.holder, null);
      assert.ok(n.vel.z > 0);
      for (let i = 0; i < 180 && !n.bounced; i++) sim.update(1 / 120);
      assert.equal(n.contact, selected);
      assert.ok(n.bounced && n.fuse > 0 && n.vel.z < 0);
    });
  }
}
