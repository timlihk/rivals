import test from 'node:test';
import assert from 'node:assert/strict';
import { applySet, newLobby } from '../src/lobby_state.js';
import { cleanRules } from '../src/net_validate_lobby.js';
import { assignRoles } from '../src/bot_roles.js';
import { regroup } from '../src/companion.js';

test('companions require the host option and a validated boolean outside live play',()=>{
  const l=newLobby(), on=applySet(l,'companions',true);
  assert.ok(!l.rules.companions); assert.equal(cleanRules(on.rules).companions,true);
  assert.equal(cleanRules({...l.rules,companions:'1'}),null);
  assert.equal(applySet({...l,live:true},'companions',true).rules,l.rules);
  assert.ok(!applySet(on,'companions',false).rules.companions);
});
function fixture(){
  const list=[1,2,100,101].map(id=>({id,team:0,owner:id,kind:id>=100?'bot':'remote',
    ent:{id,team:0,alive:true,body:{x:id,y:0,z:0}}}));
  const g={time:1,tdm:{rules:{companions:true}},roster:{list},net:{recovery:{away:new Set()}},
    nav:{randomNear:(x,y,z)=>({x,h:y,z})}};
  for (const c of list) c.ent.game=g;
  return {g,list,ents:list.map(c=>c.ent)};
}
test('two humans share two bots stably despite order, brief deaths, distance and disconnects',()=>{
  const {g,list,ents:[a,b,x,y]}=fixture();
  assignRoles(g); assert.equal(x.leader,a); assert.equal(y.leader,b);
  list.reverse(); a.body.x=50; b.body.x=98; assignRoles(g); assert.equal(y.leader,b);
  a.alive=false; assignRoles(g); assert.equal(x.leader,b);
  a.alive=true; assignRoles(g); assert.equal(x.leader,a);
  g.net.recovery.away.add(1); assignRoles(g); assert.equal(x.leader,b);
  b.alive=false; assignRoles(g); assert.equal(x.leader,null);
});
test('regroup has separate entry and release distances and throttles replanning',()=>{
  const {g,ents:[a,,x]}=fixture(); assignRoles(g);
  assert.equal(regroup(x).x,a.body.x); assert.equal(regroup(x),null);
  g.time+=3; x.body.x=a.body.x+12; assert.ok(regroup(x));
  g.time+=3; x.body.x=a.body.x+4; assert.equal(regroup(x),null);
  g.time+=3; x.body.x=a.body.x+12; assert.equal(regroup(x),null);
});
