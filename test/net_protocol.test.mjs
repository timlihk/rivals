// Protocol leftovers in the net layer: the state flag budget (fx), the one list of touch presets, and the
// frame that skips the timestamp. Each check keeps a rule that used to be duplicated or undocumented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NET_LIMITS, NET, FX_NEXT_FREE } from '../src/config_net.js';
import { cleanMsg } from '../src/net_validate.js';
import { order } from '../src/touch_profile.js';
import { RELOAD_BIT } from '../src/net_reload.js';

const ST = { t: 'st', x: 1, y: 0, z: 0, yaw: 0, w: 'ar', l: 1, ts: 5 };

test('the fx field has room for the next flag and names it', () => {
  // bits in use (src/net_special.js stateFx, src/net_states.js botFx, src/net_reload.js): 1..512
  const used = [1, 2, 4, 8, 16, 32, 64, 128, 256, RELOAD_BIT];
  assert.equal(Math.max(...used), 512);
  assert.equal(RELOAD_BIT, 512);
  assert.equal(FX_NEXT_FREE, 1024, 'the next free flag bit');
  assert.ok(FX_NEXT_FREE > Math.max(...used));
  assert.equal(NET_LIMITS.fx, FX_NEXT_FREE * 2 - 1, 'the cap admits the next bit and one spare');
  assert.ok(cleanMsg({ ...ST, fx: FX_NEXT_FREE }), 'a state can carry the next flag today');
  assert.ok(cleanMsg({ ...ST, fx: NET_LIMITS.fx, rl:0 }));
  assert.equal(cleanMsg({ ...ST, fx: NET_LIMITS.fx + 1 }), null, 'and nothing above the cap');
  assert.equal(cleanMsg({ ...ST, fx: -1 }), null);
});

test('touch presets are one list: the profile order is what the wire accepts', () => {
  for (const preset of [...order, 'mouse']) {
    const d = cleanMsg({ t: 'touchPreset', preset, ts: 1 });
    assert.ok(d && d.preset === preset, preset);
  }
  for (const cap of order) {
    const d = cleanMsg({ t: 'touchPreset', preset: 'standard', cap, ts: 1 });
    assert.ok(d && d.cap === cap, 'cap ' + cap);
  }
  assert.equal(cleanMsg({ t: 'touchPreset', preset: 'super', ts: 1 }), null);
  assert.equal(cleanMsg({ t: 'touchPreset', preset: 'standard', cap: 'super', ts: 1 }), null);
});

test('sendNow stamps the timestamp like every other send', async () => {
  const { Net } = await import('../src/net.js');
  const net = new Net(), sent = [];
  net.ws = { readyState: 1, send: (raw) => sent.push(JSON.parse(raw)) };
  net.room = 'TEST'; net.me = 1; net.hostId = 1;
  net.roster = [{ id: 1 }, { id: 2 }];
  net.clock.offset = 0; // serverNow() is then the page clock
  net.sendNow({ t: 'again' }, 2);
  assert.equal(sent.length, 1);
  const d = sent[0].d;
  assert.equal(d.t, 'again');
  assert.ok(Number.isFinite(d.ts), 'a message without ts is refused by every receiver');
  assert.ok(Math.abs(d.ts - performance.now()) < 1000);
  assert.equal(sent[0].to, 2);
  // an explicit stamp is kept
  net.sendNow({ t: 'again', ts: 1234 }, 2);
  assert.equal(sent[1].d.ts, 1234);
});

test('the keepalive pings do not use the state budget', () => {
  assert.equal(NET.keepaliveMs, 25000, 'the keepalive stays on its documented interval');
  assert.equal(cleanMsg({ ...ST, ka: 1 })?.ka, undefined, 'the keepalive marker is stripped from state');
});
