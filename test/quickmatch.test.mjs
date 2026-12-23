import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { freePort } from '../tools/net-lib.mjs';
import { quickCases } from './helpers/quickmatch_cases.mjs';
import { backoff, lifecycle } from '../src/net_reconnect.js';
import { PairDirectory } from '../src/relay_pair.cjs';
let proc, url;
const grace = 600, windowMs = 600;
before(async () => {
  const port = await freePort({ env:'RIVALS_QUICK_PORT', avoid:[8080] });
  url = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath,['server.js',String(port)], { stdio:'ignore', env:{ ...process.env,
    HOST:'127.0.0.1', PUBLIC:'1', TRUSTED_TUNNEL_IP:'127.0.0.1', HEARTBEAT_MS:'3000', RESUME_MS:String(grace), PAIR_MS:String(windowMs) } });
  for(let i=0;i<60;i++) {
    try { if((await fetch(url+'/info')).ok) return; } catch {}
    await new Promise(r=>setTimeout(r,50));
  }
  throw new Error('fixture relay did not start');
});
after(()=>proc?.kill());
quickCases(test,()=>url, grace, windowMs);

test('sleep, BFCache and foreground lifecycle transitions and capped backoff', () => {
  for (const e of ['freeze','visibilitychange']) assert.equal(lifecycle(e,true,false),'sleep');
  assert.equal(lifecycle('pagehide',false,true),'sleep');
  assert.equal(lifecycle('pagehide',true,false),'leave');
  for (const e of ['pageshow','resume','visibilitychange']) assert.equal(lifecycle(e,false,true),'wake');
  assert.deepEqual([0,1,2,3,4,10].map(backoff),[250,500,1000,2000,4000,4000]);
});
test('most recent nearby room and previous partner across address changes', () => {
  const d = new PairDirectory();
  const ad = (room,last) => ({room,last,name:room,invite:room});
  d.act(1,'a',ad('First','old'),false,0);
  d.act(2,'b',ad('Other','prev'),false,1);
  assert.equal(d.act(3,'a',ad('Guest','prev'),false,2).name,'Other');
  assert.equal(d.act(4,'a',ad('Fourth'),false,2).name,'First');
  assert.equal(d.act(4,'a',{},true,60001).t,'error');
});

test('a page with an open but unresponsive socket enters recovery once', async () => {
  const { Net } = await import('../src/net.js');
  const n = new Net(), events = [];
  n.room = 'ABCD'; n.me = 2; n.hostId = 1; n.roster = [{id:1,n:'Ada'},{id:2,n:'Ben'}];
  const ws = n.ws = {readyState:1, close() {this.readyState=3;}};
  n.onstatus = (event,id) => events.push([event,id]);
  n.recovery.accept({token:'f'.repeat(48),grace:45000,away:[]});
  n.recovery.lastPong = 0;
  n.recovery.beat();
  assert.equal(ws.readyState,3);
  assert.equal(n.room,'ABCD');
  assert.deepEqual(events,[['away',2]]);
  n.recovery.beat();
  assert.equal(events.length,1);
  n.close();
});
