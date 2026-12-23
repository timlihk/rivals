// The game glue of the team callouts (src/callouts.js, src/voice_watch.js, src/voice_radio.js) on a fake game:
// who may say what, what travels, what each machine derives itself. No sound: no AudioContext, no speech engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Callouts } from '../src/callouts.js';
import { Roster } from '../src/combatants.js';
import { renderRadio } from '../src/voice_radio.js';
import { VOICE, VOICE_RADIO } from '../src/config_voice.js';

const body = (x, y, z) => ({ x, y, z, vx: 0, vz: 0 });
function ent(id, x, z, extra = {}) {
  return { id, alive: true, life: 1, hp: 100, body: body(x, 0, z), name: 'N' + id, weapons: { ar: { reloading: false } }, current: 'ar', ...extra };
}
function fakeGame({ host = true, online = false } = {}) {
  const R = new Roster(); R.me = 1;
  const player = ent(1, 0, 0, { yaw: 0 });
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: player });
  R.add({ id: 2, team: 0, kind: 'remote', owner: 2, ent: ent(2, 5, 0, { remote: true, reloading: false }) });
  R.add({ id: 101, team: 0, kind: 'bot', owner: 1, ent: ent(101, -30, 0, { senses: { tracks: new Map() } }) });
  R.add({ id: 102, team: 0, kind: 'bot', owner: 1, ent: ent(102, 6, 6, { senses: { tracks: new Map() } }) });
  R.add({ id: 201, team: 1, kind: 'bot', owner: 1, ent: ent(201, 0, -40, { senses: { tracks: new Map() } }) });
  const sent = [];
  return {
    sent, settings: { callouts: true, captions: true, voiceVol: 1 }, mode: 'tdm', tdm: { id: 7, counting: true }, time: 0, state: 'live',
    roster: R, player, isHost: host, mp: online ? {} : null, net: { hostId: 1, send: (m) => sent.push(m) },
    audio: { vol: 1, world: null }, mapKey: 'town', params: new URLSearchParams(), nades: { list: [] },
  };
}
const run = (c, g, secs) => { for (let i = 0; i < secs * 30; i++) { g.time += 1 / 30; c.tick(1 / 30); } };

test('a bot spots an enemy: the line names where it is for this listener', () => {
  const g = fakeGame(), c = new Callouts(g);
  run(c, g, 0.1);
  g.tdm.counting = false; run(c, g, 0.2); // round start line
  run(c, g, 4);
  c.perceive('spot', g.roster.get(101).ent, { x: 0, y: 0, z: 30 });
  run(c, g, 0.2);
  const last = c.log[c.log.length - 1];
  assert.equal(last.kind, 'spot');
  assert.match(last.text, /^(Enemy|Contact), behind you!$/);
  assert.equal(last.radio, true, '30 m away: on the radio');
  assert.equal(c.log[0].kind, 'roundStart');
});

test('enemy bots never speak to this listener; humans do not make perception calls', () => {
  const g = fakeGame(), c = new Callouts(g);
  c.tdm = g.tdm; run(c, g, 0.1);
  assert.equal(c.raise('spot', 201, { x: 0, y: 0, z: 0 }), false, 'enemy');
  assert.equal(c.raise('spot', 2, { x: 0, y: 0, z: 0 }), false, 'a human team-mate does not spot automatically');
  assert.equal(c.raise('spot', 1, { x: 0, y: 0, z: 0 }), false, 'the listener himself');
  assert.equal(c.raise('nadeOut', 2), true, 'a human team-mate throwing is said');
});

test('online host: perception lines go out as vo (both teams); derived lines do not', () => {
  const g = fakeGame({ online: true }), c = new Callouts(g);
  run(c, g, 0.1);
  c.perceive('spot', g.roster.get(201).ent, { x: 1, y: 0, z: 1 });
  assert.deepEqual(g.sent.map((m) => [m.t, m.s, m.k, m.m]), [['vo', 201, 0, 7]]);
  c.raise('reload', 101);
  assert.equal(g.sent.length, 1);
});

test('a client takes vo only from the host, for host bots', () => {
  const g = fakeGame({ host: false, online: true }), c = new Callouts(g);
  run(c, g, 0.1);
  g.tdm.counting = false; run(c, g, 4);
  c.onNet({ t: 'vo', s: 102, k: 0, m: 7, p: [0, 0, -20], ts: 1 }, 2);
  c.onNet({ t: 'vo', s: 102, k: 0, m: 6, p: [0, 0, -20], ts: 1 }, 1);
  run(c, g, 0.2);
  assert.notEqual(c.log[c.log.length - 1].kind, 'spot', 'not from a client, not from another match');
  c.onNet({ t: 'vo', s: 102, k: 0, m: 7, p: [0, 0, -20], ts: 1 }, 1);
  run(c, g, 0.2);
  assert.match(c.log[c.log.length - 1].text, /^(Enemy|Contact), ahead of you!$/);
  assert.equal(c.log[c.log.length - 1].radio, false, 'bot 102 is 8.5 m away: heard in the room');
  c.perceive('spot', g.roster.get(102).ent, { x: 0, y: 0, z: 0 });
  assert.equal(g.sent.length, 0, 'a client never forwards');
});

test('team-mates\' own state, derived on every machine: reload (in contact), hurt, low hp, grenade out', () => {
  const g = fakeGame(), c = new Callouts(g);
  run(c, g, 0.1); g.tdm.counting = false; run(c, g, 5);
  const before = c.log.length;
  g.roster.get(2).ent.reloading = true; // a remote human's reload flag, from its state
  run(c, g, 1);
  assert.equal(c.log.length, before, 'no contact: a reload at spawn stays quiet');
  g.roster.get(102).ent.hp = 80;          // hurt
  run(c, g, 3);
  assert.equal(c.log[c.log.length - 1].kind, 'hurt');
  g.roster.get(2).ent.reloading = false; run(c, g, 0.5);
  g.roster.get(2).ent.reloading = true; run(c, g, 3);
  assert.equal(c.log[c.log.length - 1].kind, 'reload');
  g.nades.list.push({ owner: 101, holder: null, def: null, pos: body(0, 0, 0) });
  run(c, g, 3);
  assert.equal(c.log[c.log.length - 1].kind, 'nadeOut');
  run(c, g, VOICE.window); // the budget of the last window is spent: a fresh window
  g.roster.get(101).ent.hp = 20; run(c, g, 2);
  assert.equal(c.log[c.log.length - 1].kind, 'lowHp');
});

test('host perception: a bot that sees an enemy frag warns, once', () => {
  const g = fakeGame(), c = new Callouts(g);
  run(c, g, 0.1); g.tdm.counting = false; run(c, g, 5);
  g.physics = { losVec: () => true };
  const n = { owner: 201, id: 7, holder: null, def: null, pos: body(6, 0, 4) };
  g.nades.list.push(n);
  run(c, g, 1);
  const warn = c.log.filter((l) => l.kind === 'nadeWarn');
  assert.equal(warn.length, 1);
  assert.equal(warn[0].who, 'N102', 'the bot near the grenade, not the far one');
});

test('a death: the nearest team-mate bot calls it; the killer bot says clear when it knows no other enemy', () => {
  const g = fakeGame(), c = new Callouts(g);
  run(c, g, 0.1); g.tdm.counting = false; run(c, g, 5);
  g.roster.get(2).name = 'Kai';
  g.roster.get(2).ent.alive = false;
  c.onKill({ v: 2, s: 201 });
  run(c, g, 0.2);
  assert.equal(c.log[c.log.length - 1].kind, 'manDown');
  assert.equal(c.log[c.log.length - 1].who, 'N102');
  run(c, g, 5);
  g.roster.get(201).ent.alive = false;
  c.onKill({ v: 201, s: 101 });
  run(c, g, 0.2);
  assert.equal(c.log[c.log.length - 1].kind, 'clear');
});

test('settings: both off is silent; captions alone still log; a duel never speaks', () => {
  const g = fakeGame(), c = new Callouts(g);
  g.settings = { callouts: false, captions: false, voiceVol: 1 };
  run(c, g, 0.1); g.tdm.counting = false; run(c, g, 1);
  assert.equal(c.log.length, 0);
  g.settings = { callouts: false, captions: true, voiceVol: 0 };
  c.perceive('spot', g.roster.get(101).ent, { x: 0, y: 0, z: -30 }); run(c, g, 0.2);
  assert.equal(c.log[c.log.length - 1].spoken, false);
  g.mode = 'duel';
  assert.equal(c.on(), false);
});

test('the radio buffers are made in code, bounded, with the configured lengths', () => {
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const k of ['in', 'out', 'bed']) {
    const b = renderRadio(k, VOICE_RADIO, rnd);
    const secs = k === 'in' ? VOICE_RADIO.clickSecs : k === 'out' ? VOICE_RADIO.tailSecs : VOICE_RADIO.bedSecs;
    assert.equal(b.length, Math.round(secs * VOICE_RADIO.rate));
    let peak = 0; for (const x of b) { assert.ok(Number.isFinite(x)); peak = Math.max(peak, Math.abs(x)); }
    assert.ok(peak > 0.01 && peak <= 1, k + ' peak ' + peak);
  }
  assert.ok(VOICE.nearM > 0);
});

test('speech: only local, plain voices; nothing in an automated browser; volume 0 in measure mode', async () => {
  const { Speech } = await import('../src/voice_speech.js');
  const voices = [
    { name: 'Samantha', lang: 'en-US', localService: true }, { name: 'Bubbles', lang: 'en-US', localService: true },
    { name: 'Google US English', lang: 'en-US', localService: false }, { name: 'Tingting', lang: 'zh-CN', localService: true },
  ];
  const spoken = [];
  class U { constructor(t) { this.text = t; } }
  const synth = { getVoices: () => voices, speak: (u) => spoken.push(u), cancel: () => {}, addEventListener: () => {} };
  const win = (webdriver) => ({ speechSynthesis: synth, SpeechSynthesisUtterance: U, navigator: { webdriver } });
  const s = new Speech(win(false)); s.warm();
  assert.deepEqual(s.byLang.en.map((v) => v.name), ['Samantha']);
  assert.deepEqual(s.byLang.zh.map((v) => v.name), ['Tingting']);
  assert.equal(s.speak('Grenade!', 'en', 3, 0.5), true);
  assert.equal(spoken[0].voice.name, 'Samantha'); assert.equal(spoken[0].volume, 0.5);
  const t = new Speech(win(true)); t.warm();
  assert.equal(t.available('en'), false); assert.equal(t.speak('x', 'en', 0, 1), false);
  const m = new Speech(win(true), { measure: true }); m.warm(); m.speak('x', 'en', 0, 1);
  assert.equal(spoken[spoken.length - 1].volume, 0);
});

test('Capture the Flag: a team-mate who takes their flag or returns ours says so; enemies and the listener do not', () => {
  const g = fakeGame(), c = new Callouts(g);
  run(c, g, 0.1); g.tdm.counting = false; run(c, g, 5);
  c.director.reset();
  c.onFlag(1, 'take', 102); // our bot took Red's flag
  run(c, g, 0.2);
  assert.equal(c.log[c.log.length - 1].kind, 'flagGot');
  c.director.reset();
  c.onFlag(0, 'return', 2); // a human team-mate returned ours
  run(c, g, 0.2);
  assert.equal(c.log[c.log.length - 1].kind, 'flagBack');
  const n = c.log.length;
  c.director.reset();
  c.onFlag(0, 'take', 201); // an enemy took ours: the announcer's call, no team line
  c.onFlag(1, 'take', 1);   // the listener himself
  c.onFlag(1, 'drop', 102);
  run(c, g, 0.5);
  assert.equal(c.log.length, n);
});
