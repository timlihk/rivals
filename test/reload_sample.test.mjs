import test from 'node:test';
import assert from 'node:assert/strict';
import { WeaponState } from '../src/weapon_state.js';
import { encodeReload, applyReload, RELOAD_BIT } from '../src/net_reload.js';
import { cleanMsg } from '../src/net_validate.js';
import { fillBotStates, fillState } from '../src/net_states.js';
const body={x:0,y:0,z:0,vx:0,vy:0,vz:0};
function game(ws){
  const ent={body,yaw:0,pitch:0,hp:100,alive:true,life:1,current:ws.id,weapons:{[ws.id]:ws},gun:{}};
  return {player:ent,arsenal:{current:ws.id,states:ent.weapons},time:1,netSync:{pingField:()=>undefined},
    gadgets:{lock:{}},roster:{me:1,list:[{kind:'bot',id:100,owner:1,ent}]}};
}
test('both state streams carry the actual stage on late samples, including empty and resumed cycles',()=>{
  const ws=new WeaponState('m4a1'), g=game(ws), puppet={};
  ws.ammo=0; ws.startReload();
  for(const [dt,stage] of [[.2,'out'],[.4,'unchambered'],[.3,'ready']]){
    ws.update(dt*ws.reloadDur);
    const st=cleanMsg({...fillState(g,{}),ts:1});
    const bot=cleanMsg({t:'S',ts:1,a:fillBotStates(g,[])});
    assert.equal(st.rl,bot.a[0].rl);
    applyReload(puppet,st.rl);
    assert.equal(puppet.reloadStage,stage);
    assert.ok(Math.abs(puppet.reloadF-ws.reloadT/ws.reloadDur)<.005);
    if(stage==='out'){ws.cancelReload(); ws.startReload(); ws.update(.1*ws.reloadDur);}
  }
  ws.cancelReload(); assert.ok(!('rl' in fillState(g,{})));
  applyReload(puppet,undefined); assert.equal(puppet.reloadF,-1);
});
test('a shell restarts the phase and malformed samples fail for humans and bots',()=>{
  const ws=new WeaponState('shotgun'), p={}; ws.ammo=0; ws.startReload();
  ws.update(ws.reloadDur*.9); applyReload(p,encodeReload(ws)); assert.ok(p.reloadF>.8);
  ws.update(ws.reloadDur*.2); applyReload(p,encodeReload(ws)); assert.equal(p.reloadF,0);
  assert.equal(p.reloadStage,'shell');
  const st={...fillState(game(ws),{}),ts:1};
  for(const patch of [{rl:NaN},{rl:-1},{rl:0.5},{rl:99999},{rl:null},{fx:0},{w:'knife'},{fx:RELOAD_BIT,rl:undefined}]){
    const bad={...st,...patch};
    assert.equal(cleanMsg(bad),null); assert.equal(cleanMsg({t:'S',ts:1,a:[{...bad,i:100}]}),null);
  }
});
