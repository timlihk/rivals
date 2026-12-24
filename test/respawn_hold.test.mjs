// Unit tests for the team-mode respawn weapon-pick hold state machine and TdmLifePart integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { TEAM } = await import('../src/config_team.js');
const { setMatchRules, respawnDelay } = await import('../src/rules.js');
const { createRespawnHold, holdRespawn, requestDeploy, stepRespawnHold } = await import('../src/respawn_hold.js');
const { TdmLifePart } = await import('../src/mode_tdm_life.js');

test('TEAM.respawnPickMax is 20 s', () => {
  assert.equal(TEAM.respawnPickMax, 20);
});

test('pure state machine: no interaction matches standard and realistic countdowns to the frame', () => {
  for (const delay of [TEAM.respawn, TEAM.respawn * 0.6]) {
    const at = 12.5;
    const s0 = createRespawnHold(at, delay, TEAM.respawnPickMax);
    assert.equal(s0.minAt, at + delay);
    assert.equal(s0.maxAt, at + TEAM.respawnPickMax);
    assert.equal(s0.held, false);
    assert.equal(s0.deploy, false);

    const before = stepRespawnHold(s0, at + delay - 1e-6);
    assert.equal(before.spawn, false);
    assert.equal(before.phase, 'auto');
    assert.ok(before.minLeft > 0);

    const exact = stepRespawnHold(s0, at + delay);
    assert.equal(exact.spawn, true);
    assert.equal(exact.phase, 'auto');
    assert.equal(exact.minLeft, 0);
  }
});

test('pure state machine: interaction holds past normal countdown without mutating prior state', () => {
  const at = 10;
  const s0 = createRespawnHold(at, 4, TEAM.respawnPickMax);
  const s1 = holdRespawn(s0);
  assert.equal(s0.held, false);
  assert.equal(s1.held, true);
  assert.equal(holdRespawn(s1), s1);

  for (const now of [at + 1, at + 4, at + 10, at + 19.999]) {
    const r = stepRespawnHold(s1, now);
    assert.equal(r.spawn, false);
    assert.equal(r.phase, 'held');
  }
});

test('pure state machine: deploy before countdown waits, deploy after respawns at once, deploy ignored if not held', () => {
  const at = 10;
  const s0 = createRespawnHold(at, 4, 20);
  const ignored = requestDeploy(s0, at + 2);
  assert.equal(ignored.state, s0);
  assert.equal(ignored.spawnNow, false);

  const s1 = holdRespawn(s0);
  const early = requestDeploy(s1, at + 1.2);
  assert.equal(early.spawnNow, false);
  assert.equal(early.state.deploy, true);
  assert.equal(s1.deploy, false);

  const waiting = stepRespawnHold(early.state, at + 3.9);
  assert.equal(waiting.spawn, false);
  assert.equal(waiting.phase, 'deploying');
  assert.ok(waiting.minLeft > 0);

  const ready = stepRespawnHold(early.state, at + 4);
  assert.equal(ready.spawn, true);
  assert.equal(ready.phase, 'deploying');
  assert.equal(ready.minLeft, 0);

  const immediate = requestDeploy(s1, at + 10);
  assert.equal(immediate.spawnNow, true);
  assert.equal(immediate.state.deploy, true);
});

test('pure state machine: hold caps at TEAM.respawnPickMax in both presets and clamps maxHold >= delay', () => {
  for (const delay of [TEAM.respawn, TEAM.respawn * 0.6]) {
    const at = 5;
    const s1 = holdRespawn(createRespawnHold(at, delay, TEAM.respawnPickMax));
    const beforeCap = stepRespawnHold(s1, at + TEAM.respawnPickMax - 0.01);
    assert.equal(beforeCap.spawn, false);
    assert.equal(beforeCap.phase, 'held');

    const atCap = stepRespawnHold(s1, at + TEAM.respawnPickMax);
    assert.equal(atCap.spawn, true);
    assert.equal(atCap.phase, 'held');
    assert.equal(atCap.maxLeft, 0);
  }

  const clamped = createRespawnHold(1, 4, 2);
  assert.equal(clamped.maxAt, 5);
});

function lifeStub(rp = 'standard') {
  const c = { id: 1, kind: 'local', team: 0, ent: { alive: false, life: 3, hp: 0 }, name: 'ME' };
  const bot = { id: 100, kind: 'bot', team: 0, ent: { alive: false, life: 2, hp: 0 }, name: 'ACE' };
  const sent = [], later = [], pressed = new Set(), spawns = [];
  const g = Object.create(TdmLifePart.prototype);
  Object.assign(g, {
    mode: 'tdm', state: 'live', paused: false, mp: { role: 'guest' }, time: 10, myId: 1,
    tdm: { id: 7, names: new Map([[1, { n: 'ME' }], [9, { n: 'FOX' }], [100, { n: 'ACE' }]]), dead: null, pick: null, unspawned: false, stats: { shots: 0, hits: 0, heads: 0, dealt: 0 } },
    net: { send(m) { sent.push(m); }, flush() {} },
    roster: { get: (id) => (id === 1 ? c : id === 100 ? bot : null), local: c, list: [c, bot] },
    later: (t, fn) => { later.push({ t, fn }); },
    input: { hit: (code) => pressed.has(code) },
    arsenal: {
      root: { visible: false }, shots: 0, hits: 0, heads: 0, dealt: 0,
      loadout: 'ar', resets: 0,
      setLoadout(id) { this.loadout = id; },
      reset() { this.resets++; this.root.visible = true; },
    },
    hud: { setScope() {} },
    hudTeam: { last: null, respawn(v) { this.last = v; } },
    spectate: { begin() { this.began = true; }, end() { this.ended = true; }, update() {}, target: 0, active: false, lost() {} },
    settings: { primary: 'ar' },
    setSetting(k, v) { g.settings[k] = v; },
    lastHurtInfo: { by: 9 },
  });
  setMatchRules(g, { rp });
  g._statReport = () => {};
  g._tdmKillEvent = () => true;
  g._tdmRetiring = () => false;
  g._tdmPickSpawn = () => [1, 0, 2];
  g._tdmSpawnAt = (cc, p) => {
    cc.ent.alive = true;
    cc.ent.life++;
    spawns.push({ id: cc.id, p, loadout: g.arsenal.loadout, t: g.time });
  };
  return { g, c, bot, sent, later, pressed, spawns };
}

for (const rp of ['standard', 'realistic']) {
  test(`TdmLifePart (${rp}): no interaction respawns on the exact normal delay frame`, () => {
    const { g, c, spawns } = lifeStub(rp);
    const delay = respawnDelay(g);
    g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
    assert.ok(g.tdm.dead);
    g.time = 10 + delay - 0.001;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 0);
    assert.equal(g.hudTeam.last.phase, 'auto');
    g.time = 10 + delay;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].loadout, 'ar');
    assert.equal(g.tdm.dead, null);
  });

  test(`TdmLifePart (${rp}): picking a weapon holds respawn without deploying until Deploy or cap`, () => {
    const { g, c, spawns } = lifeStub(rp);
    g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
    g.time = 11;
    g._tdmLifeFrame(1 / 60);
    g.hudTeam.last.onPick('shotgun');
    assert.equal(g.tdm.pick, 'shotgun');
    assert.equal(spawns.length, 0);

    g.time = 10 + respawnDelay(g) + 5;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 0);
    assert.equal(g.hudTeam.last.phase, 'held');
    assert.ok(g.hudTeam.last.holdSeconds > 0);

    g.hudTeam.last.onDeploy();
    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].loadout, 'shotgun');
    assert.equal(g.tdm.dead, null);
  });

  test(`TdmLifePart (${rp}): deploy before normal countdown waits until countdown ends`, () => {
    const { g, c, spawns } = lifeStub(rp);
    const delay = respawnDelay(g);
    g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
    g.time = 10.5;
    g._tdmLifeFrame(1 / 60);
    g.hudTeam.last.onInteract();
    g.hudTeam.last.onPick('m4a1');
    g.hudTeam.last.onDeploy();
    assert.equal(spawns.length, 0);

    g.time = 10 + delay - 0.05;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 0);
    assert.equal(g.hudTeam.last.phase, 'deploying');
    assert.ok(g.hudTeam.last.seconds > 0);

    g.time = 10 + delay;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].loadout, 'm4a1');
  });

  test(`TdmLifePart (${rp}): 20s cap auto-deploys with selected weapon`, () => {
    const { g, c, spawns } = lifeStub(rp);
    g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
    g.time = 11;
    g._tdmLifeFrame(1 / 60);
    g.hudTeam.last.onPick('benelli');
    g.time = 10 + TEAM.respawnPickMax - 0.01;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 0);
    g.time = 10 + TEAM.respawnPickMax;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].loadout, 'benelli');
  });
}

test('TdmLifePart: Enter deploys when held (ignored when not held); matchEnd stops hold; late joiner gets hold; bots unchanged', () => {
  const { g, c, bot, later, pressed, spawns } = lifeStub('standard');
  g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
  g.time = 15;
  pressed.add('Enter');
  g._tdmLifeFrame(1 / 60);
  // Not held: Enter does nothing and normal delay elapsed -> auto-respawns via normal step
  assert.equal(spawns.length, 1);

  // Held + Enter after countdown -> deploys immediately
  c.ent.alive = false;
  g.time = 20;
  g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
  pressed.clear();
  g.time = 21;
  g._tdmLifeFrame(1 / 60);
  g.hudTeam.last.onPick('ak12');
  g.time = 26;
  pressed.add('Enter');
  g._tdmLifeFrame(1 / 60);
  assert.equal(spawns.length, 2);
  assert.equal(spawns[1].loadout, 'ak12');

  // Match end during hold prevents respawn
  c.ent.alive = false;
  g.time = 30;
  g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
  g._tdmRespawnInteract();
  g.state = 'matchEnd';
  g.time = 60;
  g._tdmLifeFrame(1 / 60);
  g._tdmDeploy();
  assert.equal(spawns.length, 2);

  // Late joiner gets the same hold
  pressed.clear();
  g.state = 'live';
  g.tdm.unspawned = true;
  g.time = 70;
  g._tdmDied(null, true);
  g._tdmPick('mp7');
  g.time = 78;
  g._tdmLifeFrame(1 / 60);
  assert.equal(spawns.length, 2);
  assert.equal(g.tdm.unspawned, true);
  g._tdmDeploy();
  assert.equal(spawns.length, 3);
  assert.equal(spawns[2].loadout, 'mp7');
  assert.equal(g.tdm.unspawned, false);

  // Bots unchanged: schedule later(respawnDelay(g))
  g.onOwnedDeath(bot, { by: 9, weapon: 'ar' });
  assert.equal(later.length, 1);
  assert.equal(later[0].t, TEAM.respawn);
});

// ---- desktop key path (src/respawn_keys.js): one key opens the picker and holds respawn ----
const keysMod = await import('../src/respawn_keys.js').catch(() => ({}));
const { RESPAWN_PICK_KEY, respawnKeyAction, handleRespawnKey, stepTile } = keysMod;

function keyRig(g) {
  const log = [];
  let open = false;
  const locked = false; // dead on desktop: the mouse is free (_tdmFreeMouse)
  const ids = ['ar', 'shotgun', 'm4a1'];
  const ctx = {
    interact: () => { log.push('interact'); g.hudTeam.last.onInteract(); },
    open: () => { open = true; log.push('open'); },
    close: () => { open = false; log.push('close'); },
    deploy: () => { log.push('deploy'); g.hudTeam.last.onDeploy(); },
    move: (dir) => log.push('move:' + dir),
    pick: (i) => { log.push('pick:' + i); g.hudTeam.last.onPick(ids[i]); },
    pause: () => log.push('pause'),
    // the keys no longer own the pointer (src/mode_tdm_life.js does): a call here is a regression
    unlock: () => { throw new Error('the key path must not unlock the pointer'); },
    lock: () => { throw new Error('the key path must not lock the pointer'); },
  };
  const state = (over = {}) => ({
    visible: !!g.tdm.dead, touch: false, open, locked, quiet: !locked,
    held: !!(g.tdm.dead && g.tdm.dead.hold && g.tdm.dead.hold.held), ...over,
  });
  const press = (code, over) => handleRespawnKey(code, state(over), ctx);
  return { log, ctx, state, press, isOpen: () => open };
}

test('respawn pick key is B, which nothing else binds', () => {
  assert.equal(RESPAWN_PICK_KEY, 'KeyB');
});

for (const rp of ['standard', 'realistic']) {
  test(`TdmLifePart (${rp}): pressing B while dead opens the picker and holds respawn at once`, () => {
    const { g, c, spawns } = lifeStub(rp);
    const delay = respawnDelay(g);
    g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
    g.time = 10 + delay - 0.05; // the last frames of the countdown: no race
    g._tdmLifeFrame(1 / 60);
    const k = keyRig(g);
    assert.equal(k.press(RESPAWN_PICK_KEY), true);
    assert.deepEqual(k.log, ['interact', 'open']);
    assert.equal(g.tdm.dead.hold.held, true);
    assert.equal(k.isOpen(), true);

    g.time = 10 + delay + 6;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 0, 'held past the normal delay');
    assert.equal(g.hudTeam.last.phase, 'held');

    assert.equal(k.press('Digit2'), true);
    assert.equal(g.tdm.pick, 'shotgun');
    assert.equal(k.press('ArrowRight'), true);
    assert.ok(k.log.includes('move:right'));

    assert.equal(k.press('Enter'), true);
    assert.equal(spawns.length, 1);
    assert.equal(spawns[0].loadout, 'shotgun');
  });
}

test('respawn keys: closing the picker (the same key, Escape) means done: the held respawn deploys instead of waiting for the cap', () => {
  for (const closeKey of [RESPAWN_PICK_KEY, 'Escape']) {
    const { g, c, spawns } = lifeStub('standard');
    const delay = respawnDelay(g);
    g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
    g.time = 11;
    g._tdmLifeFrame(1 / 60);
    const k = keyRig(g);
    k.press(RESPAWN_PICK_KEY);
    assert.equal(k.press(closeKey), true);
    assert.equal(k.isOpen(), false);
    assert.deepEqual(k.log.slice(-2), ['close', 'deploy']);
    assert.equal(g.tdm.pick, null, 'closing changes no weapon');
    assert.equal(spawns.length, 0, 'before the countdown ends nobody spawns early');
    g.time = 10 + delay;
    g._tdmLifeFrame(1 / 60);
    assert.equal(spawns.length, 1, closeKey + ': back at the normal moment, not at the 20 s cap');
  }
  // closed after the countdown ran out: the new life starts in the same key event
  const { g, c, spawns } = lifeStub('standard');
  g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
  g.time = 11;
  g._tdmLifeFrame(1 / 60);
  const k = keyRig(g);
  k.press(RESPAWN_PICK_KEY);
  k.press('Digit2');
  g.time = 10 + respawnDelay(g) + 3;
  g._tdmLifeFrame(1 / 60);
  assert.equal(spawns.length, 0);
  k.press(RESPAWN_PICK_KEY);
  assert.equal(spawns.length, 1);
  assert.equal(spawns[0].loadout, 'shotgun');
});

test('respawn keys: Escape with the picker shut pauses (the mouse is free while dead)', () => {
  const { g, c, spawns } = lifeStub('standard');
  g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
  g.time = 11;
  g._tdmLifeFrame(1 / 60);
  const k = keyRig(g);
  assert.equal(k.press('Escape', { locked: false, quiet: true }), true);
  assert.equal(k.log.at(-1), 'pause');
  assert.equal(spawns.length, 0);
});

// ---- the pointer while dead (src/mode_tdm_life.js _tdmFreeMouse / _tdmPickRelock) ----
function pointerStub(g) {
  const log = [];
  const inp = Object.assign(g.input, {
    locked: true, quietUnlock: false, touch: false,
    unlock(quiet) { log.push(quiet ? 'unlock quiet' : 'unlock'); this.locked = false; this.quietUnlock = !!quiet; },
    lock() { log.push('lock'); this.locked = true; this.quietUnlock = false; },
  });
  return { inp, log };
}

test('dead on desktop: the mouse is freed quietly for the weapon card and comes back with the new life', () => {
  const { g, c, spawns } = lifeStub('standard');
  const { inp, log } = pointerStub(g);
  g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
  g.time = 10.1;
  g._tdmLifeFrame(1 / 60);
  assert.deepEqual(log, ['unlock quiet'], 'the tiles are under a free mouse from the first frame');
  g._tdmLifeFrame(1 / 60);
  assert.deepEqual(log, ['unlock quiet'], 'asked once');
  inp.locked = true; inp.quietUnlock = false; // a click on the view or Resume locked it again
  g._tdmLifeFrame(1 / 60);
  assert.deepEqual(log, ['unlock quiet', 'unlock quiet']);
  g.time = 10 + respawnDelay(g);
  g._tdmLifeFrame(1 / 60);
  assert.equal(spawns.length, 1);
  assert.equal(log.at(-1), 'lock', 'the new life takes the pointer back');
});

test('dead on touch, with ?nolock or under the pause menu: the pointer is left alone', () => {
  for (const over of [{ touch: true }, { noLock: true }, { paused: true }]) {
    const { g, c } = lifeStub('standard');
    const { inp, log } = pointerStub(g);
    if (over.touch) inp.touch = true; else Object.assign(g, over);
    g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
    g.time = 10.1;
    g._tdmLifeFrame(1 / 60);
    assert.deepEqual(log, [], JSON.stringify(over));
  }
});

test('respawn keys: ignored on touch, when the card is hidden, and for keys that are not the picker\'s', () => {
  const s = { visible: true, touch: false, open: false, held: false, locked: true, quiet: false };
  assert.equal(respawnKeyAction(RESPAWN_PICK_KEY, { ...s, touch: true }), null);
  assert.equal(respawnKeyAction(RESPAWN_PICK_KEY, { ...s, visible: false }), null);
  assert.deepEqual(respawnKeyAction(RESPAWN_PICK_KEY, s), { type: 'open' });
  assert.equal(respawnKeyAction('Enter', s), null, 'Enter before any hold does nothing (auto respawn untouched)');
  assert.equal(respawnKeyAction('ArrowLeft', s), null, 'arrows only steer an open picker');
  assert.equal(respawnKeyAction('Digit1', s), null);
  assert.equal(respawnKeyAction('Escape', s), null, 'locked: the browser handles Esc (pause)');
  assert.equal(respawnKeyAction('Tab', { ...s, open: true }), null, 'Tab stays the scoreboard');
  assert.equal(respawnKeyAction('KeyW', { ...s, open: true }), null);
  assert.deepEqual(respawnKeyAction('Enter', { ...s, held: true }), { type: 'deploy' });
  assert.deepEqual(respawnKeyAction('Digit0', { ...s, open: true }), { type: 'pick', index: 9 });
  assert.deepEqual(respawnKeyAction('Numpad3', { ...s, open: true }), { type: 'pick', index: 2 });
  assert.deepEqual(respawnKeyAction('ArrowUp', { ...s, open: true }), { type: 'move', dir: 'up' });
  const ctx = new Proxy({}, { get: () => () => { throw new Error('nothing may run'); } });
  assert.equal(handleRespawnKey('KeyW', s, ctx), false);
  assert.equal(handleRespawnKey(RESPAWN_PICK_KEY, { ...s, touch: true }, ctx), false);
});

test('stepTile: left/right step through the list, up/down go to the nearest tile in the next row', () => {
  // two grids: 3 + 3 per row, then a second category of 2
  const R = (x, y) => ({ x, y, w: 100, h: 56 });
  const rects = [R(0, 0), R(110, 0), R(220, 0), R(0, 60), R(110, 60), R(220, 60), R(0, 150), R(110, 150)];
  assert.equal(stepTile(rects, 0, 'right'), 1);
  assert.equal(stepTile(rects, 2, 'right'), 3);
  assert.equal(stepTile(rects, 7, 'right'), 7);
  assert.equal(stepTile(rects, 0, 'left'), 0);
  assert.equal(stepTile(rects, 1, 'down'), 4);
  assert.equal(stepTile(rects, 5, 'down'), 7);
  assert.equal(stepTile(rects, 7, 'down'), 7);
  assert.equal(stepTile(rects, 4, 'up'), 1);
  assert.equal(stepTile(rects, 0, 'up'), 0);
  assert.equal(stepTile(rects, -1, 'right'), 0, 'nothing selected: start at the first tile');
});

test('respawn keys: bots and the no-key path are untouched (same delay, same later() schedule)', () => {
  const { g, bot, later } = lifeStub('realistic');
  g.onOwnedDeath(bot, { by: 9, weapon: 'ar' });
  assert.equal(later.length, 1);
  assert.equal(later[0].t, respawnDelay(g));
});

test('the card names the weapon the next life really gets: a saved special the match has off shows as the carbine', () => {
  const { g, c } = lifeStub('standard');
  g.settings.primary = 'drone';
  g.arsenal.loadoutOf = (id) => (id === 'drone' ? 'ar' : id); // src/weapons.js loadoutOf with special weapons off
  g.onOwnedDeath(c, { by: 9, weapon: 'ar' });
  g.time = 10.5;
  g._tdmLifeFrame(1 / 60);
  assert.equal(g.hudTeam.last.primary, 'ar');
  g._tdmPick('shotgun');
  g._tdmLifeFrame(1 / 60);
  assert.equal(g.hudTeam.last.primary, 'shotgun');
});
