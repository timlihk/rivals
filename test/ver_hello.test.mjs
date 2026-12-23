// The build-version handshake of a duel room: two hellos that cross must not read as a version mismatch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LobbyPart, BUILD } from '../src/lobby.js';
import { cleanMsg } from '../src/net_validate.js';

const make = () => {
  const sent = []; const notes = [];
  const g = Object.create(LobbyPart.prototype);
  Object.assign(g, { teamCtx: null, net: { peer: true, other: 2, send: (m) => sent.push(m) },
    hud: { setLan: (s) => notes.push(s), toast: (s) => notes.push(s) } });
  return { g, sent, notes };
};

test('the hello asks for an answer and the ask flag passes validation', () => {
  const { g, sent } = make();
  g._verHello();
  clearTimeout(g._verTimer);
  assert.deepEqual(sent[0], { t: 'ver', v: BUILD, q: 1 });
  assert.equal(cleanMsg({ ...sent[0], ts: 1 }).q, 1);
  assert.ok(cleanMsg({ t: 'ver', v: BUILD, ts: 1 }));
});

test('no answer yet: asks again instead of reporting a mismatch, and reports only after the last try', () => {
  const { g, sent, notes } = make();
  g._verHello();
  for (let i = 0; i < 3; i++) g._verCheck(true, true);
  clearTimeout(g._verTimer);
  assert.equal(sent.length, 4);
  assert.equal(notes.length, 0);
  g._verCheck(true, true);
  assert.match(notes[0], /Different game versions/);
});

test('a real mismatch is reported at once; the same build is silent', () => {
  const a = make(); a.g._verTries = 1; a.g._peerVer = 'older'; a.g._verCheck();
  assert.match(a.notes[0], /Different game versions/);
  const b = make(); b.g._verTries = 1; b.g._peerVer = BUILD; b.g._verCheck(true);
  assert.equal(b.notes.length, 0);
});
