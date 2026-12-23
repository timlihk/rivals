import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../src/config.js';
import { SWAP } from '../src/config_handling.js';
import { advanceSwap } from '../src/item_swap.js';

test('every pair stays within 15 percent, with distinct heavy and light phases',()=>{
  assert.deepEqual(Object.keys(SWAP).sort(),Object.keys(WEAPONS).sort());
  for (const [down] of Object.values(SWAP)) for (const [,up] of Object.values(SWAP))
    assert.ok(down+up >= .36*.85 && down+up <= .36*1.15);
  assert.ok(SWAP.knife[0]<SWAP.ar[0] && SWAP.ar[1]<SWAP.m82[1]);
});
test('remaining frame time carries to the incoming item, cancellation has no equip event',()=>{
  const a={current:'ar',pending:'knife',switchDir:1,switchT:0};
  assert.equal(advanceSwap(a,SWAP.ar[0]+.01),true);
  assert.equal(a.current,'knife'); assert.equal(a.last,'ar');
  assert.ok(Math.abs(1-a.switchT-.01/SWAP.knife[1])<1e-8);
  assert.equal(advanceSwap(a,SWAP.knife[1]),false);
  assert.equal(a.switchDir,0); assert.equal(a.switchT,0);
  a.switchDir=-1; a.switchT=.5; assert.equal(advanceSwap(a,.2),false);
  assert.equal(a.current,'knife');
});
