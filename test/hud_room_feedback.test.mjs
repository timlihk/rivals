import test from 'node:test';
import assert from 'node:assert/strict';
import { roomFeedback } from '../src/hud_room_feedback.js';

const disconnected = 'Disconnected from the LAN server.';
function closeSocket(ws, reason) {
  const event = Object.assign(new Event('close'), { code: 1008, reason });
  ws.dispatchEvent(event);
}

test('only the current join attempt reports a confirmed wrong-code cooldown', async () => {
  const net = { ws: null }, show = roomFeedback(net);
  show('Connecting…');
  const old = net.ws = new EventTarget();
  await Promise.resolve();
  show('Connecting…');
  const current = net.ws = new EventTarget();
  await Promise.resolve();
  closeSocket(old, 'join limit');
  assert.match(show(disconnected), /Disconnected/);
  show('Connecting…');
  await Promise.resolve();
  closeSocket(current, 'join limit');
  assert.match(show(disconnected), /wrong codes.*one minute/i);
  assert.match(show(disconnected), /Disconnected/);
});

test('opaque failures give a recovery path without claiming a specific cause', () => {
  const show = roomFeedback({ ws: null });
  show('Connecting…');
  assert.match(show('Cannot reach the LAN server.'), /If you tried several codes, wait one minute/);
  assert.match(show('That match already has two players.'), /room is full/);
  assert.equal(show('No match has that code. Check with the host.'), 'No match has that code. Check with the host.');
  assert.match(show('<b>Code DEMO</b>'), /<b>Code DEMO/);
});
