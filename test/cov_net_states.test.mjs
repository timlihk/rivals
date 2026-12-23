// Outgoing state messages (src/net_states.js) and their agreement with the boundary (src/net_validate.js).
// The property that matters: whatever a client sends, the receiver's cleanMsg() must accept it and
// rebuild exactly the state the sender meant (team play trims the fields equal to their defaults, the
// boundary fills them back in). A state that cleanMsg would drop is a player who has gone invisible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fillState, fillBotStates, botFx } from '../src/net_states.js';
import { stateFx } from '../src/net_special.js';
import { cleanMsg, ST_DEFAULTS } from '../src/net_validate.js';
import { decodeMove, encodeMove } from '../src/move_net.js';
import { Roster } from '../src/combatants.js';
import { WEAPONS, PLAYER } from '../src/config.js';
import { NET_LIMITS } from '../src/config_net.js';

const r2 = (v) => Math.round(v * 100) / 100;
const wrap = (a) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
// The game writes into a reused object; these are the same encoders with a fresh one each call.
const stateMsg = (g) => fillState(g, {});
const botStates = (g) => fillBotStates(g, []);

function makeGame(o = {}) {
  const R = new Roster();
  R.reset(1);
  const g = {
    mode: o.mode || 'tdm', round: o.round ?? 4, time: o.time ?? 50,
    roster: R,
    player: {
      body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true, ...(o.body || {}) },
      yaw: o.yaw ?? 0, pitch: o.pitch ?? 0, hp: o.hp ?? 100, alive: o.alive ?? true, life: o.life ?? 3,
      crouching: !!o.crouching, sliding: !!o.sliding, protectedUntil: o.protectedUntil ?? 0,
    },
    arsenal: {
      current: o.current || 'ar', spin: { spin: o.spin ?? 0 }, flameT: o.flameT ?? 0, arcT: o.arcT ?? 0, ads: o.ads ?? 0,
    },
    gadgets: { lock: { locking: !!o.locking, locked: !!o.locked } },
    netSync: { pingField: () => o.pg },
  };
  return g;
}

const STATE_KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'g', 'hp', 'a', 'w', 'l', 'fx'];
// net.js stamps every outgoing message with the relay clock; stateMsg itself leaves ts out
const TS = 1_700_000_000_000;
const through = (m) => cleanMsg({ ...m, ts: TS });

// the state a receiver rebuilds from a sent message must equal the state the sender meant
function assertRoundTrip(g, extra = {}) {
  const sent = stateMsg(g), back = through(sent);
  assert.ok(back, `cleanMsg accepted ${JSON.stringify(sent)}`);
  assert.equal(back.t, 'st');
  const b = g.player.body, p = g.player;
  const want = {
    x: r2(b.x), y: r2(b.y), z: r2(b.z), vx: r2(b.vx), vy: r2(b.vy), vz: r2(b.vz),
    yaw: g.mode === 'tdm' ? r2(wrap(p.yaw)) : r2(p.yaw), pitch: r2(p.pitch),
    g: b.onGround ? 1 : 0, hp: Math.max(0, Math.ceil(p.hp)), a: p.alive ? 1 : 0,
    w: g.arsenal.current, l: p.life, fx: back.fx, ...extra,
  };
  // r2() can round a tiny negative to -0, which trim() then drops as "equal to the default 0"
  const z = (v) => v + 0;
  for (const k of STATE_KEYS) assert.equal(z(back[k]), z(want[k]), `${k}: sent ${JSON.stringify(sent)} -> ${back[k]}, wanted ${want[k]}`);
  return { sent, back };
}

test('stateMsg: the duel sends every field, untrimmed, with the round', () => {
  const g = makeGame({ mode: 'duel', body: { x: 1.234, y: 0.5, z: -2.5, vx: 3.1, vy: -1.2, vz: 0.4, onGround: false }, yaw: 9.5, pitch: -0.3, hp: 55.4, life: 2, pg: 33 });
  const m = stateMsg(g);
  assert.deepEqual(m, {
    t: 'st', x: 1.23, y: 0.5, z: -2.5, vx: 3.1, vy: -1.2, vz: 0.4, yaw: 9.5, pitch: -0.3,
    g: 0, hp: 56, a: 1, w: 'ar', r: 4, l: 2, fx: 0, mv: ST_DEFAULTS.mv, pg: 33,
  });
  // no defaults trimmed: every state field is present
  for (const k of STATE_KEYS) assert.ok(k in m, k);
  // the duel yaw is not wrapped: an unwrapped yaw is what the old protocol sent
  assert.equal(m.yaw, 9.5);
});

test('stateMsg: team play leaves out the fields equal to their defaults', () => {
  const g = makeGame({ mode: 'tdm' });
  const m = stateMsg(g);
  assert.deepEqual(m, { t: 'st', x: 0, y: 0, z: 0, yaw: 0, w: 'ar', l: 3 });
  for (const [k, v] of Object.entries(ST_DEFAULTS)) {
    if (v === 0 && (k === 'vx' || k === 'vy' || k === 'vz' || k === 'pitch' || k === 'fx')) assert.ok(!(k in m), `${k} = ${v} is left out`);
  }
  assert.ok(!('g' in m) && !('hp' in m) && !('a' in m), 'g: 1, hp: 100 and a: 1 are the defaults');
  assert.ok(!('r' in m), 'team play has no rounds');
  // one field off its default and it is sent again
  const g2 = makeGame({ mode: 'tdm', hp: 99 });
  assert.equal(stateMsg(g2).hp, 99);
  const g3 = makeGame({ mode: 'tdm', body: { onGround: false } });
  assert.equal(stateMsg(g3).g, 0);
  const g4 = makeGame({ mode: 'tdm', alive: false, hp: 0 });
  assert.equal(stateMsg(g4).a, 0);
  assert.equal(stateMsg(g4).hp, 0);
});

test('stateMsg -> cleanMsg: the receiver rebuilds exactly what the sender meant', () => {
  const bodies = [
    {}, { x: 12.345, y: -0.004, z: 99.999 }, { vx: -7.6, vy: 6.7, vz: 0 }, { onGround: false },
    { x: -999.99, y: 0, z: 999.99, vx: 299.99, vy: -299.99, vz: 0 },
    { x: 1 / 3, y: 2 / 3, z: -1 / 7, vx: 0.005, vy: -0.005, vz: 1e-9 },
  ];
  for (const mode of ['tdm', 'duel']) {
    for (const body of bodies) {
      for (const hp of [100, 0, 0.4, 55.5, 1]) {
        for (const alive of [true, false]) {
          for (const yaw of [0, 1, -1, Math.PI, -Math.PI, 3 * Math.PI, -7.25, 1e4]) {
            const g = makeGame({ mode, body, hp, alive, yaw, pitch: -0.25, life: 9, current: 'shotgun' });
            assertRoundTrip(g, mode === 'duel' ? { r: 4 } : {});
          }
        }
      }
    }
  }
});

test('stateMsg: the yaw is wrapped for team play, so a long spin never leaves the wire range', () => {
  for (const yaw of [0, 1, -1, Math.PI, -Math.PI, 3 * Math.PI, -7.25, 1e4, -1e4, 123456.789]) {
    const g = makeGame({ mode: 'tdm', yaw });
    const m = stateMsg(g);
    assert.ok(Math.abs(m.yaw) <= Math.PI + 0.01, `yaw ${yaw} -> ${m.yaw}`);
    assert.ok(through(m), `yaw ${yaw} accepted`);
    // wrapping does not change the direction
    const d = Math.abs(Math.atan2(Math.sin(m.yaw - yaw), Math.cos(m.yaw - yaw)));
    assert.ok(d < 0.011, `yaw ${yaw} -> ${m.yaw} (off by ${d})`);
  }
});

test('stateMsg: every weapon the player can hold is a state the boundary accepts', () => {
  for (const id of Object.keys(WEAPONS)) {
    for (const mode of ['tdm', 'duel']) {
      const g = makeGame({ mode, current: id });
      const m = stateMsg(g);
      assert.equal(m.w, id);
      assert.ok(through(m), `${id} / ${mode}`);
    }
  }
});

test('stateMsg: hp is a whole number, never negative, and always inside the boundary range', () => {
  for (const hp of [100, 99.5, 0.4, 0, -0.5, -100, 1e-9, 999.4]) {
    const m = stateMsg(makeGame({ mode: 'tdm', hp }));
    const want = Math.max(0, Math.ceil(hp));
    // 100 is the shared default, so it is left out and the boundary puts it back
    assert.equal(m.hp, want === ST_DEFAULTS.hp ? undefined : want, `hp ${hp} is sent rounded, never negative`);
    const back = through(m);
    assert.ok(back, `hp ${hp} accepted`);
    assert.equal(back.hp, Math.max(0, Math.ceil(hp)));
    assert.ok(back.hp >= 0 && back.hp <= NET_LIMITS.hp);
  }
  // the full hp range the boundary allows is reachable
  for (const hp of [0, 1, 500, NET_LIMITS.hp]) assert.ok(through(stateMsg(makeGame({ mode: 'tdm', hp }))), `hp ${hp}`);
  assert.equal(through(stateMsg(makeGame({ mode: 'tdm', hp: NET_LIMITS.hp + 1 }))), null, 'one over the boundary range is dropped');
});

test('stateMsg: the state flags never exceed the boundary range, in any combination', () => {
  const cases = [
    { spin: 1, current: 'minigun' }, { flameT: 1 }, { current: 'sniper', ads: 1 }, { arcT: 1 },
    { locking: 1 }, { locked: 1 }, { crouching: 1 }, { sliding: 1 }, { protectedUntil: 100 },
    // no weapon has both spinUp (bit 1) and glint (bit 4), so the two widest states are these
    { spin: 1, current: 'minigun', flameT: 1, arcT: 1, locking: 1, locked: 1, crouching: 1, sliding: 1, protectedUntil: 100 },
    { current: 'sniper', ads: 1, flameT: 1, arcT: 1, locking: 1, locked: 1, crouching: 1, sliding: 1, protectedUntil: 100 },
  ];
  let max = 0;
  for (const c of cases) {
    for (const mode of ['tdm', 'duel']) {
      const g = makeGame({ mode, ...c });
      const m = stateMsg(g), back = through(m);
      assert.ok(back, `${JSON.stringify(c)} / ${mode}`);
      assert.ok(back.fx >= 0 && back.fx <= NET_LIMITS.fx, `fx ${back.fx}`);
      max = Math.max(max, back.fx);
    }
  }
  assert.equal(max, 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256, 'every bit but the minigun spin');
  assert.ok(max < NET_LIMITS.fx, 'well inside the boundary range');
  // the bits are the documented ones
  const g = makeGame({ mode: 'tdm', spin: 1, current: 'minigun', flameT: 1, arcT: 1, locking: 1, locked: 1, crouching: 1, sliding: 1, protectedUntil: 100 });
  assert.equal(through(stateMsg(g)).fx, 1 | 2 | 8 | 16 | 32 | 64 | 128 | 256);
  // and each alone
  const bit = (c) => through(stateMsg(makeGame({ mode: 'tdm', ...c }))).fx;
  assert.equal(bit({ spin: 1, current: 'minigun' }), 1);
  assert.equal(bit({ spin: 0.04, current: 'minigun' }), 0, 'the barrels must really be turning');
  assert.equal(bit({ spin: 1, current: 'ar' }), 0, 'only the minigun has spinUp');
  assert.equal(bit({ flameT: 1 }), 2);
  assert.equal(bit({ current: 'sniper', ads: 1 }), 4, 'a glinting scope');
  assert.equal(bit({ current: 'sniper', ads: 0.7 }), 0);
  assert.equal(bit({ current: 'ar', ads: 1 }), 0, 'only a glint weapon');
  assert.equal(bit({ arcT: 1 }), 8);
  assert.equal(bit({ locking: 1 }), 16);
  assert.equal(bit({ locked: 1 }), 32);
  assert.equal(bit({ crouching: 1 }), 64);
  assert.equal(bit({ sliding: 1 }), 128);
  assert.equal(bit({ protectedUntil: 100 }), 256);
  assert.equal(bit({ protectedUntil: 50 }), 0, 'the protection is over at the exact moment');
});

test('stateMsg: the ping field rides along only when the link measured it', () => {
  for (const pg of [undefined, 0, 1, 42, NET_LIMITS.ping - 1]) {
    for (const mode of ['tdm', 'duel']) {
      const m = stateMsg(makeGame({ mode, pg }));
      const back = through(m);
      assert.ok(back, `pg ${pg} / ${mode}`);
      assert.equal(back.pg, pg, `pg ${pg}`);
    }
  }
  // a ping the boundary would refuse is not something the link can produce
  assert.equal(through(stateMsg(makeGame({ mode: 'tdm', pg: NET_LIMITS.ping + 1 }))), null);
});

test('stateMsg: a position or speed outside the boundary range is a state the receiver drops', () => {
  // the sender must never produce one; this pins where the two ranges meet
  const over = [
    { body: { x: NET_LIMITS.pos + 1 } }, { body: { y: -NET_LIMITS.pos - 1 } }, { body: { z: NET_LIMITS.pos + 1 } },
    { body: { vx: NET_LIMITS.vel + 1 } }, { body: { vy: -NET_LIMITS.vel - 1 } },
  ];
  for (const c of over) assert.equal(through(stateMsg(makeGame({ mode: 'tdm', ...c }))), null, JSON.stringify(c));
  const ok = [
    { body: { x: NET_LIMITS.pos } }, { body: { y: -NET_LIMITS.pos } }, { body: { z: NET_LIMITS.pos } },
    { body: { vx: NET_LIMITS.vel } }, { body: { vy: -NET_LIMITS.vel } },
  ];
  for (const c of ok) assert.ok(through(stateMsg(makeGame({ mode: 'tdm', ...c }))), JSON.stringify(c));
  // the game's own limits are far inside
  assert.ok(NET_LIMITS.pos > 200 && NET_LIMITS.vel > PLAYER.sprint * 4);
});

// ------------------------------------------------------------------ the host's bots
function botGame(o = {}) {
  const g = makeGame({ mode: 'tdm', ...o });
  const mk = (id, extra = {}) => ({
    id, kind: 'bot', owner: 1, team: 0, ent: {
      body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true, ...(extra.body || {}) },
      yaw: extra.yaw ?? 0, pitch: 0, hp: extra.hp ?? 100, alive: extra.alive ?? true, life: extra.life ?? 1,
      current: extra.current || 'ar', lock: extra.lock || null, spin: { spin: extra.spin ?? 0 },
      flameT: extra.flameT ?? 0, gun: { tracking: !!extra.tracking, settleT: extra.settleT ?? 0 },
      arcT: extra.arcT ?? 0, crouching: !!extra.crouching, sliding: !!extra.sliding,
      protectedUntil: extra.protectedUntil ?? 0, remote: !!extra.remote,
    },
  });
  g.roster.add(mk(100));
  g.roster.add(mk(101, { body: { x: 5, z: 5 }, hp: 40, life: 2, current: 'minigun', spin: 1 }));
  g.roster.add(mk(102, { remote: true }));
  g.roster.add({ id: 1, kind: 'local', owner: 1, team: 0, ent: g.player });
  g.roster.add({ id: 2, kind: 'remote', owner: 2, team: 1, ent: mk(2).ent });
  return g;
}

test('botStates: only the AI bots this client owns, each with its id and trimmed fields', () => {
  const g = botGame();
  const a = botStates(g);
  assert.deepEqual(a.map((b) => b.i), [100, 101], 'not the remote puppet, not the players');
  for (const b of a) {
    assert.ok(b.i >= 100 && b.i <= NET_LIMITS.id, `bot id ${b.i}`);
    assert.ok(!('ts' in b), 'the bundle stamps the clock');
    assert.ok(!('pg' in b), 'a bot has no ping of its own');
    assert.ok(!('r' in b), 'team play has no rounds');
  }
  assert.deepEqual(a[0], { i: 100, x: 0, y: 0, z: 0, yaw: 0, w: 'ar', l: 1 });
  assert.deepEqual(a[1], { i: 101, x: 5, y: 0, z: 5, yaw: 0, hp: 40, w: 'minigun', l: 2, fx: 1 });
});

test('botStates -> cleanMsg: the whole bundle survives the boundary and rebuilds each bot', () => {
  const g = botGame();
  const a = botStates(g);
  const back = cleanMsg({ t: 'S', ts: 1_700_000_000_000, a });
  assert.ok(back, 'the bundle is accepted');
  assert.equal(back.a.length, a.length);
  for (let i = 0; i < a.length; i++) {
    const sent = a[i], got = back.a[i], ent = g.roster.get(sent.i).ent;
    assert.equal(got.i, sent.i);
    assert.equal(got.ts, 1_700_000_000_000, 'stamped with the bundle clock');
    for (const k of STATE_KEYS) {
      if (k === 'fx') continue;
      const want = { x: r2(ent.body.x), y: r2(ent.body.y), z: r2(ent.body.z), vx: r2(ent.body.vx), vy: r2(ent.body.vy), vz: r2(ent.body.vz),
        yaw: r2(wrap(ent.yaw)), pitch: r2(ent.pitch), g: ent.body.onGround ? 1 : 0, hp: Math.max(0, Math.ceil(ent.hp)),
        a: ent.alive ? 1 : 0, w: ent.current, l: ent.life }[k];
      assert.equal(got[k], want, `bot ${sent.i} ${k}`);
    }
  }
  // an empty bundle is never sent, and the boundary would drop one anyway
  const none = makeGame({ mode: 'tdm' });
  assert.deepEqual(botStates(none), []);
  assert.equal(cleanMsg({ t: 'S', ts: 1, a: [] }), null);
});

test('botStates: every bot weapon and flag combination is a bundle the boundary accepts', () => {
  for (const id of Object.keys(WEAPONS)) {
    const g = botGame();
    for (const c of g.roster.list) if (c.kind === 'bot' && c.owner === 1) c.ent.current = id;
    const a = botStates(g);
    assert.ok(cleanMsg({ t: 'S', ts: 1, a }), `${id}`);
  }
  const g = botGame();
  const e = g.roster.get(100).ent;
  e.spin.spin = 1; e.current = 'minigun'; e.flameT = 1; e.arcT = 1; e.gun.tracking = true; e.gun.settleT = 1;
  e.lock = { locking: true, locked: true }; e.crouching = true; e.sliding = true; e.protectedUntil = 1e6;
  const fx = botStates(g)[0].fx;
  // the minigun has no glint, so bit 4 stays clear: the same bits as the player in the same state
  assert.equal(fx, 1 | 2 | 8 | 16 | 32 | 64 | 128 | 256);
  assert.ok(fx <= NET_LIMITS.fx);
});

test('botFx: each flag bit on its own, and nothing for a weapon without the feature', () => {
  const g = botGame(), ent = g.roster.get(100).ent;
  const bit = (patch) => { const old = { ...ent, spin: { ...ent.spin }, gun: { ...ent.gun }, lock: ent.lock }; Object.assign(ent, { spin: { spin: 0 }, flameT: 0, arcT: 0, gun: { tracking: false, settleT: 0 }, lock: null, crouching: false, sliding: false, protectedUntil: 0, current: 'ar' }, patch); const v = botFx(g, ent); Object.assign(ent, old); return v; };
  assert.equal(bit({}), 0);
  assert.equal(bit({ current: 'minigun', spin: { spin: 1 } }), 1);
  assert.equal(bit({ current: 'minigun', spin: { spin: 0.04 } }), 0);
  assert.equal(bit({ current: 'ar', spin: { spin: 1 } }), 0);
  assert.equal(bit({ flameT: 0.1 }), 2);
  assert.equal(bit({ current: 'sniper', gun: { tracking: true, settleT: 0.5 } }), 4);
  assert.equal(bit({ current: 'sniper', gun: { tracking: true, settleT: 0.3 } }), 0, 'not settled yet');
  assert.equal(bit({ current: 'sniper', gun: { tracking: false, settleT: 1 } }), 0, 'not pointed at anyone');
  assert.equal(bit({ current: 'ar', gun: { tracking: true, settleT: 1 } }), 0);
  assert.equal(bit({ arcT: 0.1 }), 8);
  assert.equal(bit({ lock: { locking: true, locked: false } }), 16);
  assert.equal(bit({ lock: { locking: false, locked: true } }), 32);
  assert.equal(bit({ crouching: true }), 64);
  assert.equal(bit({ sliding: true }), 128);
  assert.equal(bit({ protectedUntil: g.time + 1 }), 256);
  assert.equal(bit({ protectedUntil: g.time }), 0);
});

test('botFx: an unknown weapon or a missing lock never throws', () => {
  const g = botGame(), ent = g.roster.get(100).ent;
  ent.current = 'nope'; ent.lock = null;
  assert.equal(botFx(g, ent), 0);
  ent.current = 'toString';
  assert.equal(botFx(g, ent), 0);
  ent.current = '__proto__';
  assert.equal(botFx(g, ent), 0);
});

// stateFx read WEAPONS[ar.current] with no fallback, so an arsenal.current that is not a WEAPONS key (a stale
// value in the saved settings, say) made stateMsg() throw inside the net tick. It now falls back to {} like botFx.
test('stateFx tolerates an unknown current weapon the way botFx does', () => {
  // a known weapon: its flags are unchanged
  assert.equal(stateFx(makeGame({ current: 'minigun', spin: 1 })), 1, 'the barrels turn');
  assert.equal(stateFx(makeGame({ current: 'sniper', ads: 1 })), 4, 'the scope glints');
  assert.equal(stateFx(makeGame({ current: 'ar', spin: 1, ads: 1 })), 0, 'a weapon without the feature');
  // an unknown one: no weapon flags, no throw, whatever the key looks like
  for (const w of ['nope', 'toString', 'constructor', '__proto__', '', undefined, null, 42, {}]) {
    const g = makeGame({ current: 'ar' });
    g.arsenal.current = w;
    assert.doesNotThrow(() => stateFx(g), `weapon ${String(w)}`);
    assert.equal(stateFx(g), 0, `weapon ${String(w)}`);
  }
  // the flags that do not depend on the weapon are still reported for an unknown one
  const g = makeGame({ current: 'ar', flameT: 1, arcT: 1, locking: true, locked: true, crouching: true, sliding: true, protectedUntil: 1e9 });
  g.arsenal.current = 'nope';
  assert.equal(stateFx(g), 2 | 8 | 16 | 32 | 64 | 128 | 256);
  // and stateMsg no longer throws: it builds the state, and the boundary drops it as before (weapon ids
  // must be known, src/net_validate.js) instead of the net tick dying
  const m = stateMsg(g);
  assert.equal(m.w, 'nope');
  assert.equal(cleanMsg({ ...m, ts: 1_700_000_000_000 }), null);
});

test('human traversal and host AI cover lean survive outgoing state and boundary validation', () => {
  for (const mode of ['duel', 'tdm']) {
    const g = makeGame({ mode });
    for (const kind of ['vault', 'mantle']) {
      g.player.moveCode = () => encodeMove(0, 3 / 7, kind);
      const pose = decodeMove(through(stateMsg(g)).mv);
      assert.equal(pose.kind, kind);
      assert.equal(pose.vaultPhase, 3 / 7);
    }
  }
  const g = botGame();
  g.roster.get(100).ent.lean = -.625;
  const bundle = cleanMsg({ t: 'S', ts: TS, a: botStates(g) });
  assert.equal(decodeMove(bundle.a.find(bot => bot.i === 100).mv).lean, -.625);
  assert.equal(decodeMove(bundle.a.find(bot => bot.i === 101).mv).lean, 0);
  g.roster.get(100).ent.vaultState = { active: true, kind: 'vault', phase: .55 };
  const active = cleanMsg({ t: 'S', ts: TS, a: botStates(g) });
  const vault = decodeMove(active.a.find(bot => bot.i === 100).mv);
  assert.equal(vault.kind, 'vault');
  assert.equal(vault.vaultPhase, 4 / 7);
});
