import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { CombatPart } from '../src/hits.js';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { receiveReceipt, reportLoss } from '../src/hit_receipt.js';

const point = {x:0,y:0,z:-5};
const ack = { t:'hurtAck', v:2, s:1, l:3, q:1, loss:9, kill:false, ts:30 };
function setup() {
  const g = new CombatPart(), calls = [];
  const ent = { life:3, remote:true, alive:true, hp:100, body:point, damage(...args){ g.q=args.at(-1); } };
  const c = {id:2, owner:2, ent};
  Object.assign(g,{ camera:new PerspectiveCamera(), time:5, player:{alive:true,life:1}, input:{touch:true},
    state:'live', round:1, physics:{los:()=>true}, roster:{localId:1,get:()=>c},
    hud:{num:(p,v)=>calls.push(v),hitmarker:k=>calls.push(k)}, audio:{hit:()=>calls.push('sound'),kill:()=>calls.push('killSound')} });
  return {g,c,calls,fire:(p=point)=>g.hit(2,10,'head',{...p},'ar',1)};
}

test('touch sees no speculative damage, then one actual number and sound',()=>{
  const {g,calls,fire}=setup();
  fire(); assert.equal(g.q,1); assert.deepEqual(calls,[]);
  receiveReceipt(g,ack); receiveReceipt(g,ack);
  assert.deepEqual(calls,[9,'head','sound']);
});
test('hidden, off-screen and subsequently occluded contacts never confirm',()=>{
  const {g,calls,fire}=setup();
  fire({...point,z:1}); assert.equal(g.q,undefined);
  g.physics.los=()=>false; fire(); assert.equal(g.q,undefined);
  g.physics.los=()=>true; fire(); g.physics.los=()=>false;
  receiveReceipt(g,ack); g.physics.los=()=>true; receiveReceipt(g,ack);
  assert.deepEqual(calls,[]);
});
test('receipts bind both lives, match, expiry, loss and pending id',()=>{
  for (const alter of [(g,c)=>c.ent.life++,g=>g.player.life++,g=>g.round++,g=>g.time+=4,g=>g.mpId++]) {
    const {g,c,calls,fire}=setup(); g.mpId=9; fire(); alter(g,c);
    receiveReceipt(g,ack); assert.deepEqual(calls,[]);
  }
  const {g,calls,fire}=setup(); fire();
  for (const patch of [{s:2},{v:1},{l:4},{q:2},{loss:40}]) receiveReceipt(g,{...ack,...patch});
  assert.deepEqual(calls,[]);
});
test('only owner can confirm, invalid fields fail closed, zero damage sends nothing',()=>{
  const {g,c}=setup();
  assert.deepEqual(cleanMsg(ack),ack);
  for (const patch of [{loss:NaN},{q:0},{l:-1},{kill:'no'}]) assert.equal(cleanMsg({...ack,...patch}),null);
  assert.equal(senderOk(ack,1,g.roster,2),false); assert.equal(senderOk(ack,2,g.roster,2),true);
  const sent=[]; g.net={send:m=>sent.push(m)};
  reportLoss(g,{...ack,dmg:10},c,100); assert.equal(sent.length,0);
  c.ent.hp=91; reportLoss(g,{...ack,dmg:10},c,100);
  const {ts,...wire}=ack;
  assert.deepEqual(sent,[wire]);
});
