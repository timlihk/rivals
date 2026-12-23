import test from 'node:test';
import assert from 'node:assert/strict';
import { SnapBuffer, NetClock } from '../src/net_interp.js';
import { NET } from '../src/config_net.js';

const state = (ts,x) => ({ts,x,y:0,z:0,vx:5,vy:0,vz:0,g:1,yaw:0,pitch:0});
const walk = t => state(t,t/200);

test('a short timestamp interval cannot project a sub-teleport displacement 15.6 m', () => {
  const buf = new SnapBuffer(NET);
  buf.push(state(0,0),0);
  buf.push(state(20,1.56),20);
  const pose = buf.sample(1000,{});
  assert.ok(pose.x - 1.56 <= 2.5 + 1e-9);
  assert.equal(pose.vx,0);
});

for (const packetsFirst of [true,false]) test('3 s receiver freeze, packets first = '+packetsFirst, () => {
  const buf = new SnapBuffer(NET), pose = {};
  for (let t=0;t<=1000;t+=20) {
    if (t%40===0) buf.push(walk(t),t);
    buf.sample(t,pose);
  }
  const previous = pose.x;
  if (!packetsFirst) buf.sample(4000,pose);
  for (let t=1040;t<=4000;t+=40) buf.push(walk(t),4000);
  buf.sample(4000,pose);
  assert.ok(Math.abs(previous-pose.x)<0.4, 'first visible frame stays near the last visible pose');
  for (let t=4020;t<=5000;t+=20) {
    const old = pose.x;
    if (t%40===0) buf.push(walk(t),t);
    buf.sample(t,pose);
    assert.ok(Math.abs(old-pose.x)<0.85, 'no single-frame jump');
  }
  assert.ok(Math.abs(pose.x-pose.rt/200)<0.25);
  assert.ok(buf.delay<90);
});

test('one TCP head-of-line blockage is one jitter event, irrespective of batch length', () => {
  const buf = new SnapBuffer(NET);
  for (let t=0;t<=4000;t+=20) {
    if (t===3000) for(let s=2640;s<3000;s+=40) buf.push(walk(s),t);
    if (t%40===0 && (t<=2600 || t>=3000)) buf.push(walk(t),t);
    buf.sample(t,{});
  }
  assert.ok(buf.delay < 90, String(buf.delay));
});

test('delayed pongs queued before resume cannot shift fresh clock estimates', () => {
  const clock = new NetClock(NET);
  clock.add(10,1012,14);
  clock.resume(3014);
  for (let s=30;s<=2700;s+=200) assert.equal(clock.add(s,s+1002,3015),false);
  assert.equal(clock.offset,1000);
  assert.equal(clock.add(3020,4022,3024),true);
  assert.equal(clock.offset,1000);
});

test('post-resume mixed frames retain scores and fresh fire, including addressed shots', async t => {
  const { Net } = await import('../src/net.js');
  t.mock.method(globalThis.performance,'now',()=>3000);
  t.after(()=>Reflect.deleteProperty(globalThis,'document'));
  globalThis.document = {hidden:false};
  const n = new Net(), heard = [];
  n.clock.add(10,1012,14);
  n.resumeTs = 3900;
  n.on = (d,f) => heard.push([d.t,f]);
  n._deliver({t:'b',m:[{t:'fire',ts:3000},{t:'S',ts:3000},{t:'sc',ts:3000},{t:'fire',ts:3990}]},2);
  globalThis.document.hidden = true;
  n.resumeTs = -Infinity;
  n._deliver({t:'fire',ts:4000},2);
  n._deliver({t:'st',ts:3000},2);
  n._deliver({t:'st',ts:3990},2);
  assert.deepEqual(heard,[['sc',2],['fire',2],['st',2]]);
});

test('a late first pong cannot mix local-uptime poses with relay-epoch poses', async () => {
  const { Net } = await import('../src/net.js');
  const n = new Net(), messages = [];
  n.room = 'TEST'; n.me = 1; n.roster = [{id:1},{id:2}];
  n.ws = {readyState:1,send:raw=>messages.push(JSON.parse(raw))};
  assert.ok(Math.abs(n.serverNow()-Date.now())<50);
  n.send({t:'st'}); n.send({t:'S'});
  assert.equal(messages.length,0);
  const t = performance.now();
  n.clock.add(t,performance.timeOrigin+t,t);
  n.send({t:'st'});
  assert.ok(Math.abs(messages[0].d.ts-Date.now())<50);
});

test('hidden frames can simulate while the next visible draw still starts at the last visible pose', () => {
  const b = new SnapBuffer(NET), out = {};
  let before;
  for (let t=0;t<=4000;t+=20) {
    b.push(walk(t),t);
    b.sample(t,out);
    if (t===1000) { before = out.x; b.visibility(true); }
  }
  b.visibility(false);
  assert.ok(Math.abs(b.sample(4020,out).x-before)<1e-9);
  for (let t=4040;t<=5020;t+=20) {
    b.push(walk(t),t);
    const last = out.x;
    b.sample(t,out);
    assert.ok(Math.abs(out.x-last)<=NET.resumeStep+1e-9);
  }
  assert.ok(Math.abs(out.x-out.rt/200)<0.25);
});

test('several simulation ticks cannot spend the correction allowance for one draw twice', () => {
  const b = new SnapBuffer(NET), out = {};
  let draw = 0, lastDrawn;
  for (let t=0;t<=1000;t+=10) {
    if (t%40===0) b.push(walk(t),t);
    b.sample(t,out,draw);
    if (t%40===0) { lastDrawn = out.x; draw++; }
  }
  b.visibility(true,draw);
  b.visibility(false,draw);
  for (let t=4000;t<=5000;t+=10) {
    if (t%40===0) b.push(walk(t),t);
    b.sample(t,out,draw);
    if (t%40===0) {
      assert.ok(Math.abs(out.x-lastDrawn) <= NET.resumeStep+1e-9, '25 Hz display, 100 Hz simulation');
      lastDrawn = out.x;
      draw++;
    }
  }
  assert.ok(Math.abs(out.x-out.rt/200)<0.25);
});

test('late remote detonations retire each replica without a historical explosion', async () => {
  const { Grenades } = await import('../src/grenades.js');
  const { Projectiles } = await import('../src/projectiles.js');
  const { Stickies } = await import('../src/stickies.js');
  for (const Type of [Grenades, Projectiles, Stickies]) {
    const replica = {owner:2,id:19,mesh:{},pos:{set(){}}};
    const removed = [];
    const pool = Object.assign(Object.create(Type.prototype),{
      game:{roster:{isMine:()=>false},scene:{remove:mesh=>removed.push(mesh)}}, list:[replica]
    });
    pool.boom(2,19,[1,2,3],true);
    assert.equal(pool.list.length,0);
    assert.deepEqual(removed,[replica.mesh]);
  }
});

test('a host snapshot supplies the first missing spawn after rejoin, once and for the matching game only', async () => {
  const { recoveryMessage } = await import('../src/lobby_recovery.js');
  let spawns = 0;
  const game = { net: { host: false, hostId: 1 }, mp: { role: 'guest' }, mode: 'duel',
    state: 'countdown', round: 0, mpId: 4, _waitRound: true, awaitDuel: false,
    map: { spawnsA: [[0,0,0]], spawnsB: [[1,0,1]] }, hud: { setScore() {} }, player: {},
    nextRound(d) { spawns++; this._waitRound = false; this.round = d.n; } };
  const packet = { t: 'duelSync', ts: 10, id: 4, n: 2, phase: 'live', score: [1,0],
    clock: 80, count: 0, end: 0, flip: true, ia: 0, ib: 0 };
  recoveryMessage(game, packet, 2);
  recoveryMessage(game, {...packet, id: 3}, 1);
  recoveryMessage(game, {...packet, ib: 1}, 1);
  assert.equal(spawns, 0);
  recoveryMessage(game, packet, 1);
  assert.equal(spawns, 1);
  assert.equal(game.state, 'live');
  assert.deepEqual(game.score, [0,1]);
  recoveryMessage(game, {...packet, score: [1,1]}, 1);
  assert.deepEqual(game.score, [0,1]);
});
