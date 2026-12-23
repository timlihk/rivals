import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRules, cleanLobbyMsg } from '../src/net_validate_lobby.js';
import { cleanMsg } from '../src/net_validate.js';
import { TdmScorePart } from '../src/mode_tdm_score.js';
import { createPractice, recordPractice, tryRespawn, startScoring, progressCount } from '../src/shared_practice.js';

function fixture(){
  const calls=[];
  const player={life:7,alive:true,hp:90,yaw:0,pitch:0,body:{x:0,z:0}};
  const g={player,isHost:true,time:4,state:'live',tdm:{rules:{practice:true},id:4},input:{},
    roster:{list:[{id:1,kind:'local'},{id:2,kind:'remote'},{id:100,kind:'bot'}]},
    _tdmDied:()=>calls.push('picker'), _tdmBackToLobby:()=>calls.push('lobby'), _teamStartMatch:()=>calls.push('match')};
  g.tdm.practice=createPractice(g);
  return {g,calls,p:g.tdm.practice};
}
test('only boolean practice and bounded human progress are accepted',()=>{
  const r={kills:10,mins:3};
  assert.equal(cleanRules({...r,practice:true}).practice,true);
  assert.equal(cleanRules({...r,practice:1}),null);
  assert.ok(!cleanRules(r).practice);
  const s={t:'st',ts:2,x:0,y:0,z:0,yaw:0,w:'ar',l:1};
  assert.equal(cleanMsg({...s,pr:7}).pr,7);
  for(const pr of [-1,1.5,8,'7']) assert.equal(cleanMsg({...s,pr}),null);
});
test('only a host team start may carry practice, never the saved lobby or a Hold start',()=>{
  const rules={kills:10,mins:3,practice:true};
  const start={t:'start',mode:'tdm',id:1,map:'town',wx:'clear',ws:9,t0:20,dur:180000,ts:2,rules,
    roster:[{id:1,n:'ACE',team:0,bot:0}]};
  assert.equal(cleanLobbyMsg(start,1,1).rules.practice,true);
  assert.equal(cleanLobbyMsg(start,2,1),null);
  assert.equal(cleanLobbyMsg({...start,mode:'hold',pts:[[0,0,0],[1,0,1],[2,0,2]]},1,1),null);
  const lobby={t:'lobby',mode:'tdm',map:'town',wx:'clear',size:4,fill:true,diff:['normal','normal'],
    seq:1,rules,members:[],bots:[],live:false,ts:2};
  assert.ok(cleanLobbyMsg({...lobby,rules:{kills:10,mins:3}},1,1));
  assert.equal(cleanLobbyMsg(lobby,1,1),null);
});
test('movement, aim and a completed redeploy count individually and exclude bots and parked players',()=>{
  const {g,calls,p}=fixture(); recordPractice(g); assert.equal(p.done,0);
  g.player.body.x=3; recordPractice(g); assert.equal(p.done,1);
  g.player.yaw=1; recordPractice(g); assert.equal(p.done,3);
  tryRespawn(g); tryRespawn(g); assert.deepEqual(calls,['picker']);
  assert.equal(p.done,3); assert.equal(g.player.alive,false);
  g.player.alive=true; g.player.life++; recordPractice(g); assert.equal(p.done,7);
  assert.equal(progressCount(g),'1/2');
  g.roster.list[1].practiceDone=7; assert.equal(progressCount(g),'2/2');
  g.net={recovery:{away:new Set([2])}}; assert.equal(progressCount(g),'1/1');
});
test('a practice death cannot award a point or advance the match timer',()=>{
  const {g}=fixture(); const s=TdmScorePart.prototype;
  g.tdm.dur=180000; g.tdm.t0=0; g.time=900; g._tdmNow=()=>900000;
  assert.equal(s._tdmKillEvent.call(g,{v:2,s:1,l:7}),false);
  assert.equal(s._tdmTimeLeft.call(g),180000);
});
test('scoring needs the active host and starts fresh once, never by finishing tasks',()=>{
  const {g,calls}=fixture(); startScoring(g);
  g.time+=5; g.isHost=false; startScoring(g);
  assert.deepEqual(calls,[]);
  g.isHost=true; startScoring(g); startScoring(g);
  assert.deepEqual(calls,['lobby','match']);
});
test('ordinary matches ignore both practice actions',()=>{
  const {g,calls}=fixture(); g.tdm={rules:{}}; tryRespawn(g); startScoring(g); assert.deepEqual(calls,[]);
});
