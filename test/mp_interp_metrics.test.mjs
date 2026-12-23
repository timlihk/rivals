import test from 'node:test';
import assert from 'node:assert/strict';
import { puppetStats, startDelay } from '../tools/mp-check.mjs';

test('compare the displayed pose to the transmitted life and timestamp even with an unrelated wall clock', () => {
  const wire = { owner: [] }, recs = { receiver: [] };
  for (let t = 0; t <= 8000; t += 40) {
    wire.owner.push([1, t, t / 200, 0, 1, 2]);
    const rt = t - 80, ready = t >= 800;
    recs.receiver.push([100000 + t, [1, rt / 200, 0, 1, 2, 0, rt, ready ? 80 : 140, 80, t, ready, t % 80]]);
  }
  const [p] = puppetStats(recs, { wire, stall: null });
  assert.ok(p.nMov > 100 && p.nShown > 100);
  assert.ok(p.rtP95 < 1e-9);
  assert.ok(p.nUnderrun > 0 && p.nUnderrun < p.nShown);
  assert.ok(p.buffered95 < 1e-9 && p.underrun95 < 1e-9);
  assert.ok(Math.abs(p.p95 - 0.4) < 1e-9);
  const [start] = startDelay(recs,{receiver:100000});
  assert.equal(start.max - start.steady,60);
  assert.equal(start.maxExcess,0);
  recs.receiver.forEach(row => { row[1][1] += 2; });
  assert.ok(puppetStats(recs,{wire,stall:null})[0].rtP95 >= 2);
});

test('a missing source trajectory yields no qualifying motion evidence', () => {
  const recs = { receiver: [[1000,[1,0,0,1,1,0,950,60,60,1000,true]]] };
  assert.deepEqual(puppetStats(recs,{wire:{},stall:null}),[]);
});

test('the old 30 ms startup gate fails a correct pose when the sender starts at five ticks per second', async () => {
  const { SnapBuffer } = await import('../src/net_interp.js');
  const { NET } = await import('../src/config_net.js');
  const buffer = new SnapBuffer(NET), rows = [];
  let next = 0, peak = 0;
  for (let t=0;t<=10000;t+=10) {
    if (t>=next) {
      buffer.push({ts:t,x:t/200,y:0,z:0,vx:5,vy:0,vz:0,g:1,yaw:0,pitch:0},t);
      next += t<1000 ? 200 : 1000/30;
    }
    const view = buffer.sample(t,{});
    rows.push([100000+t,[1,view.x,0,1,1,0,view.rt,buffer.delay,buffer.target,t,buffer.lagSure]]);
    if (t>=200 && t<1000) peak = Math.max(peak,Math.abs(view.x-view.rt/200));
  }
  const [d] = startDelay({receiver:rows},{receiver:100000});
  assert.ok(d.max-d.steady>30);
  assert.ok(d.maxExcess<10);
  assert.ok(peak<1e-9);
});
