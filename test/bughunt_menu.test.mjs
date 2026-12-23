// Regression tests for start-page, settings load, duel lobby state, and pause/settings-block defects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSettings } from '../src/settings_load.js';
import { modeTile } from '../src/menu_facts.js';
import { LobbyPart } from '../src/lobby.js';
import { TeamNetPart } from '../src/lobby_net.js';
import { recoveryStatus } from '../src/lobby_recovery.js';
import { DuelPart } from '../src/mode_duel.js';
import { TdmEndPart } from '../src/mode_tdm_end.js';

const DEFAULTS = {
  sens: 1, adsSens: 1, touchSens: 1, fov: 80, vol: 0.7, quality: 'auto',
  invertY: false, voice: true, difficulty: 'normal', primary: 'ar',
  map: 'pier', mode: 'solo', weather: 'clear', lensFx: true,
  batterySaver: false, showFps: false, minimap: true, rules: 'standard', rulesFF: false,
};

test('Defect 5: readSettings normalizes stale/invalid/prototype values and modeTile guards prototype difficulty keys', () => {
  const stale = readSettings(DEFAULTS, JSON.stringify({
    map: 'freight',
    primary: 'knife',
    weather: 'blizzard',
    difficulty: 'insane',
    mode: 'ctf',
    quality: 'ultra2',
  }));
  assert.equal(stale.map, 'pier', 'removed map falls back via mapKey');
  assert.equal(stale.primary, 'ar', 'non-primary weapon falls back to default primary');
  assert.equal(stale.weather, 'clear', 'unknown weather falls back to default weather');
  assert.equal(stale.difficulty, 'normal', 'unknown difficulty falls back to default difficulty');
  assert.equal(stale.mode, 'solo', 'unknown mode falls back to default mode');
  assert.equal(stale.quality, 'auto', 'unknown quality falls back to default quality');

  const proto = readSettings(DEFAULTS, JSON.stringify({
    primary: 'toString',
    weather: 'constructor',
    difficulty: 'toString',
    quality: 'valueOf',
  }));
  assert.equal(proto.primary, 'ar');
  assert.equal(proto.weather, 'clear');
  assert.equal(proto.difficulty, 'normal');
  assert.equal(proto.quality, 'auto');

  // modeTile itself must not treat Object.prototype keys like 'toString' as valid difficulty keys
  const mt = modeTile({ mode: 'solo', difficulty: 'toString' }, 'standard');
  assert.match(mt.detail, /Veteran/, 'modeTile falls back to normal (Veteran) instead of looking up toString');
});

test('Defect 7: stale hostOpts is cleared across duel exits/transitions and PLAY updates on roster events', () => {
  // 1. _teamVer transition from teamJoin into duel guest must clear stale hostOpts
  const joiner = {
    teamCtx: { online: true, pending: true },
    lobby: null,
    hostOpts: { map: 'town', wx: 'night', rp: 'realistic' },
    net: { host: false, hostId: 1 },
    settings: { map: 'pier' },
    setSetting() {},
    _teamStatus() {},
    _verHello() {},
    _verCheck() {},
    hud: { setLan() {} },
  };
  assert.equal(TeamNetPart.prototype._teamVer.call(joiner, { v: 'dev' }, 1), true);
  assert.equal(joiner.hostOpts, null, '_teamVer clears stale hostOpts when becoming duel guest');

  // 2. Duel guest receiving left/closed/ended clears hostOpts, closes socket on left, and syncs settings
  const prevDoc = globalThis.document;
  globalThis.document = { querySelectorAll: () => [] };
  try {
    let closed = 0, synced = 0, playRefreshed = 0;
    const guest = {
      teamCtx: null,
      hostOpts: { map: 'town', wx: 'rain', rp: 'realistic' },
      mp: { role: 'guest', map: 'pier' },
      state: 'menu',
      settings: { mode: 'lan' },
      net: {
        role: 'guest', room: 'ABCD', peer: false,
        close() { closed++; this.room = null; },
      },
      hud: {
        setLan() {},
        syncSettings() { synced++; },
        _playAction() { playRefreshed++; },
        toast() {},
      },
      _inMatch: () => false,
      _teamNetStatus: () => false,
      toMenu() {},
    };
    LobbyPart.prototype._onNetStatus.call(guest, 'roster');
    assert.equal(playRefreshed, 1, 'duel roster update refreshes PLAY button state');

    LobbyPart.prototype._onNetStatus.call(guest, 'left');
    assert.equal(guest.hostOpts, null, 'guest hostOpts cleared when host closes room');
    assert.equal(closed, 1, 'guest closes WebSocket when host leaves duel room');
    assert.equal(synced, 1, 'guest re-enables menu tiles via syncSettings');

    guest.hostOpts = { map: 'school', wx: 'fog', rp: 'realistic' };
    LobbyPart.prototype._onNetStatus.call(guest, 'closed');
    assert.equal(guest.hostOpts, null, 'hostOpts cleared on socket close');
    assert.equal(synced, 2, 'syncSettings called on socket close');

    guest.hostOpts = { map: 'namwai', wx: 'clear', rp: 'realistic' };
    assert.equal(recoveryStatus(guest, 'ended', 'Expired'), true);
    assert.equal(guest.hostOpts, null, 'hostOpts cleared when seat recovery ends');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Defect 8: ending a match while paused clears paused, hides pause overlay, and returns hud.settingsEl to settingsHome', () => {
  const prevDoc = globalThis.document;
  const settingsHome = { children: [], appendChild(el) { this.children.push(el); } };
  const settingsEl = { id: 'settingsBlock' };
  globalThis.document = { getElementById: (id) => (id === 'settingsHome' ? settingsHome : null) };
  try {
    // 1. Duel matchEnd while paused
    const duelShows = [];
    const duel = {
      state: 'live',
      paused: true,
      score: [5, 2],
      timeScale: 0.3,
      taken: 40,
      audio: { silenceLoops() {}, matchEnd() {}, say() {} },
      hud: {
        settingsEl,
        show(id, on) { duelShows.push([id, on]); },
        setScope() {},
        showEnd() {},
      },
      arsenal: { shots: 10, hits: 5, heads: 2, dealt: 500, root: { visible: true } },
      input: { setTouchVisible() {}, unlock() {} },
    };
    DuelPart.prototype.matchEnd.call(duel);
    assert.equal(duel.paused, false, 'duel matchEnd clears paused');
    assert.ok(duelShows.some(([id, on]) => id === 'pause' && on === false), 'duel matchEnd hides pause screen');
    assert.equal(settingsHome.children.at(-1), settingsEl, 'duel matchEnd returns settingsEl to settingsHome');

    // 2. Team / Hold _tdmEnd while paused
    settingsHome.children.length = 0;
    const tdmShows = [];
    const tdm = {
      state: 'live',
      paused: true,
      timeScale: 1,
      tdm: { over: null, stats: { shots: 0, hits: 0, heads: 0, dealt: 0 }, score: { k: [10, 5], tab: {} } },
      player: { alive: false },
      audio: { silenceLoops() {}, matchEnd() {}, say() {} },
      spectate: { end() {} },
      hudTeam: { respawn() {}, scoreboard() {}, protect() {}, end() {} },
      roster: { local: { team: 0 } },
      hud: {
        settingsEl,
        show(id, on) { tdmShows.push([id, on]); },
        setScope() {},
      },
      arsenal: { root: { visible: true } },
      input: { matchActive: true, setTouchVisible() {}, unlock() {} },
      _tdmEndScreen() {},
    };
    TdmEndPart.prototype._tdmEnd.call(tdm, 0);
    assert.equal(tdm.paused, false, 'team _tdmEnd clears paused');
    assert.ok(tdmShows.some(([id, on]) => id === 'pause' && on === false), 'team _tdmEnd hides pause screen');
    assert.equal(settingsHome.children.at(-1), settingsEl, 'team _tdmEnd returns settingsEl to settingsHome');
  } finally {
    globalThis.document = prevDoc;
  }
});
