import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Object3D } from 'three';
import { COMBAT as C } from '../src/config_combat.js';
import { GRENADE, WEAPONS } from '../src/config.js';
import { Physics } from '../src/physics.js';
import { sampleBurst } from '../src/frag_exposure.js';
import { Grenades } from '../src/grenades.js';
import { updateFrag, tossSpeed } from '../src/frag_control.js';
import { onNetSpecial } from '../src/net_special.js';
import { playable } from '../src/net_validate_play.js';
import { blast } from '../src/blast.js';
import { nearbyHazard } from '../src/bot_escape.js';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { hitResponse, fallDamage, blastResponse } from '../src/combat_response.js';
import { reportPasses, receivePass } from '../src/round_pass.js';
import { Ballistics } from '../src/ballistics.js';
import { Roster } from '../src/combatants.js';
import { bankAim, stepBotFrag, throwGrenade } from '../src/bot_arms.js';
import { NetGamePart } from '../src/net_game.js';
import { BUILD } from '../src/lobby.js';
import { ContactWorld, resetContact } from '../src/loose_contact.js';

const point = (x,y,z) => new Vector3(x,y,z);
const wall = (minX,maxX,minY,maxY,minZ,maxZ,surface='concrete') => ({minX,maxX,minY,maxY,minZ,maxZ,surface});
const body = {x:4,y:0,z:0,h:2,r:0.3};
const chest = point(4,1,0), origin = point(0,1,0);
const exposure = (boxes,x=0) => sampleBurst(new Physics(boxes),point(x,1,0),chest,body,7.5,{});

test('burst rays measure full, partial and zero exposure against actual map boxes', () => {
  const open = exposure([]), half = exposure([wall(2,2.2,-2,1.02,-4,4)]);
  assert.equal(open.visible,1); assert.ok(half.visible>0 && half.visible<1);
  assert.ok(half.damage < open.damage && half.pressure < open.pressure);
  assert.deepEqual(exposure([wall(2,2.2,-2,4,-4,4)]), {damage:0,pressure:0,visible:0});
  const door = exposure([wall(2,2.2,-2,4,-4,-.85),wall(2,2.2,-2,4,.85,4)]);
  assert.equal(door.visible,1); assert.ok(door.pressure < open.pressure);
  const corner = exposure([wall(2,2.2,-2,4,-0.7,0.7)]);
  assert.equal(corner.visible,0); assert.ok(corner.pressure>0 && corner.pressure < open.pressure);
  assert.equal(corner.damage,corner.pressure*C.pressureShare);
  assert.equal(exposure([],-4).damage,0); assert.equal(exposure([],3.5).damage,1);
  assert.ok(open.damage < exposure([],1).damage);
});

function fragWorld(mine) {
  const sent = [], pin = [], booms = [];
  const player = {life:2,alive:true,pitch:0,body:{x:0,y:0,z:0,h:2,r:.3,vx:0,vy:0,vz:0},
    chest:v=>v.set(0,1,0),eyePos:v=>v.set(0,1.6,0),aimDir:v=>v.set(0,0,1)};
  const g = {mp:{},myId:mine?1:2,player,scene:{remove(){}},state:'live',input:{touch:false},
    roster:{isMine:()=>mine,dmgMul:()=>1,list:[{id:1,kind:'local',ent:player}]},
    physics:new Physics([]),fx:{contacts:new ContactWorld([]),explosion:p=>booms.push(p.toArray())},
    net:{send:m=>sent.push(m)},netSync:{ffSeconds:()=>0},audio:{pin:()=>pin.push('pin'),click:()=>pin.push('tick'),explosion(){}},
    hit:(id,dmg)=>{player.hp=100-dmg;},distTo:()=>0,panTo:()=>0,time:0,puppet:()=>player};
  const sim = g.nades = new Grenades(g);
  sim.spawn = (pos,vel,owner,def,id) => {
    const n={id:id||3,owner,pos:pos.clone(),vel:vel.clone(),spin:new Vector3(),mesh:new Object3D(),fuse:GRENADE.fuse,rule:{gravity:0}};
    resetContact(n); sim.list.push(n); return n;
  };
  g.spawnGrenade=(...a)=>sim.spawn(...a);
  return {g,sim,player,sent,pin,booms};
}
test('pin, hold, swipe, release and owner burst use one identity and one fuse over the wire', () => {
  for (const hz of [30,60,120]) {
    const a=fragWorld(true), b=fragWorld(false), ar={game:a.g,grenades:2,throwLock:0,switchDir:0};
    let down=true, edge=true, frames=0, packets=0;
    const i={hit:()=>edge,down:()=>down,touch:true,fragSwipe:C.swipe};
    const advance=()=>{
      updateFrag(ar,i,a.player,true); edge=false;
      a.sim.update(1/hz); frames++;
      for (;packets<a.sent.length;packets++) {
        const msg=cleanMsg({...a.sent[packets],ts:frames});
        assert.ok(msg); onNetSpecial(b.g,msg);
      }
      b.sim.update(1/hz);
    };
    advance();
    assert.equal(ar.grenades,1); assert.equal(a.sim.list.length,1); assert.equal(b.sim.list[0].holder,b.player);
    for(let j=1;j<hz;j++) advance();
    down=false; advance();
    assert.equal(a.sent[0].id,a.sent[1].id); assert.equal(a.sent[1].held,0);
    assert.ok(Math.abs(a.sent[1].fuse-(GRENADE.fuse-1))<1e-9);
    assert.equal(a.sent[1].v[2],GRENADE.throwSpeed); assert.ok(a.pin.includes('tick'));
    assert.equal(b.sim.list.length,1); assert.equal(b.sim.list[0].holder,null);
    while(a.sim.list.length && frames<hz*4) advance();
    assert.ok(Math.abs(frames/hz-GRENADE.fuse)<1/hz);
    assert.deepEqual(b.booms[0],a.sent[2].p); assert.equal(b.booms.length,1);
    assert.equal(b.player.hp,undefined);
  }
  assert.ok(tossSpeed(0,0)<tossSpeed(C.swipe,0));
  assert.equal(tossSpeed(0,10),tossSpeed(999,0));
});
test('overholding bursts once at the holder and a dead holder drops the armed object', () => {
  for(const died of [false,true]) {
    const a=fragWorld(true), n=a.sim.prime(a.player,1);
    a.sim.update(.8); a.player.alive=!died;
    a.sim.update(.02);
    if(died) { assert.equal(n.holder,null); assert.equal(a.sent[1].held,0); }
    a.sim.update(2); a.sim.update(1);
    assert.equal(a.booms.length,1); assert.equal(a.sent.filter(m=>m.t==='boom').length,1);
    if(!died) assert.ok(a.player.hp<=0);
  }
});
test('damage response is graded by strength and zone, landings by impact speed', () => {
  const a={}, b={}, c={};
  assert.ok(hitResponse(a,40,'head',false,false)>hitResponse(b,40,'limb',true,false));
  assert.ok(hitResponse({},20,'limb',false,false)>hitResponse({},20,'body',false,false));
  assert.ok(b.hurtSlow>a.hurtSlow); assert.ok(hitResponse(c,5,'body',false,false)<a.passStress);
  assert.equal(fallDamage(6),0); assert.equal(fallDamage(C.safeLanding),0);
  assert.ok(fallDamage(20)>0 && fallDamage(20)<fallDamage(24)); assert.equal(fallDamage(32),100);
  for(const self of [false,true]) {
    const e={body:{x:4,z:0,vx:0,vy:0,vz:0}};
    blastResponse(e,origin,1,self); assert.equal(e.body.vx,self?0:C.shove);
    blastResponse(e,origin,1,self); assert.ok(e.body.vx<=C.maxShoveSpeed); assert.equal(e.body.vy,0);
    assert.equal(e.concussion,C.concussion);
  }
});
test('the host and guest carry limb, blast centre and pressure through the hit boundary',()=>{
  const base={t:'hit',s:1,v:2,l:3,dmg:9,w:'grenade',x:-3,z:5,pressure:.4,ts:1};
  const recv=[], g={roster:{get:()=>({ent:{}}),isMine:()=>true},netSync:{acceptHit:()=>true},hit:(...a)=>recv.push(a)};
  for(const m of [base,{...base,w:'ar',pressure:undefined,limb:1,leg:1}]) NetGamePart.prototype._mpHit.call(g,cleanMsg(m));
  assert.deepEqual(recv.map(a=>a[2]),['body','limb']); assert.equal(recv[1][6].leg,true);
  assert.equal(recv[0][6].pressure,.4); assert.deepEqual(recv[0][6].from,{x:-3,z:5});
  assert.equal(cleanMsg({...base,pressure:2}),null);
  assert.equal(cleanMsg({...base,w:'ar'}),null);
});
test('pass report is owner-only, once per round and life, and blocked by cover',()=>{
  const R=new Roster(); R.reset(1);
  const ent={remote:true,alive:true,life:2,head:v=>v.set(1,1,.5)};
  R.add({id:1,team:0,owner:1}); R.add({id:2,team:1,kind:'remote',owner:2,ent});
  const sent=[], g={roster:R,mpId:3,round:4,time:2,physics:new Physics([]),netSync:{renderTs:()=>3},net:{send:m=>sent.push(m)}};
  const b={owner:1,botPassMask:0,def:WEAPONS.ar,vx:800,vy:0,vz:0};
  const fire=()=>reportPasses(g,b,0,1,0,1,0,0,2,0);
  g.physics=new Physics([wall(.5,1.5,0,2,.2,.3)]); fire(); assert.equal(sent.length,0);
  g.physics=new Physics([]); fire(); fire(); assert.equal(sent.length,1);
  const d=cleanMsg({...sent[0],ts:3}); assert.ok(d); assert.ok(senderOk(d,1,R,1)); assert.equal(senderOk(d,2,R,1),false);
  let pressure=0;
  const receiver={mpId:3,round:4,roster:{get:()=>({kind:'local',ent:{life:2,nearMiss:k=>pressure+=k}}),isMine:()=>true,hostile:()=>true},audio:{whiz(){}},netSync:{acceptHit:()=>true}};
  receivePass(receiver,{...d,l:3}); receivePass(receiver,{...d,m:6}); assert.equal(pressure,0);
  receivePass(receiver,d); assert.equal(pressure,d.k);
});
test('only a matching duel hello permits the start path',()=>{
  let started=0, refused=0;
  const g={_peerVer:'older',mpId:0,net:{role:'guest'},_verCheck(){refused++},startMatch(){started++}};
  const start=()=>NetGamePart.prototype._onStart.call(g,{id:1,map:'pier'});
  start(); assert.equal(started,0); assert.equal(refused,1);
  g._peerVer=BUILD; start(); assert.equal(started,1);
});
test('a side-lob animation needs a wall near the remembered spot and a clear friendly area',()=>{
  const bot={team:-1, id:100,game:{physics:new Physics([])}}, eye=point(0,1,0);
  assert.equal(bankAim(bot,eye,12,0,1),null);
  bot.game.physics=new Physics([wall(9,15,0,4,2,2.3)]);
  assert.ok(bankAim(bot,eye,12,0,1));
  assert.equal(bankAim(bot,eye,12,0,-1),null);
  const mates=Object.assign([{id:100,x:0,y:0,cy:1,z:0},{id:101,x:11,y:0,cy:1,z:2}],{n:2});
  Object.assign(bot,{team:0,body:{x:0,y:0,z:0},eye:v=>v.copy(eye),heldFrag:{holder:bot,fuse:1,goalX:12,goalZ:0}});
  Object.assign(bot.game,{roster:{},squad:{mates:()=>mates},nades:{release:assert.fail}});
  assert.equal(bankAim(bot,eye,12,0,1),null); stepBotFrag(bot); assert.ok(bot.heldFrag.holder);
});

function flyRound({owned=true, hz=60, cover, direction, start, targetY, targetX}) {
  const R = new Roster(), hits = [];
  R.reset(owned ? 1 : 2);
  R.add({id:1, owner:1, team:0, kind:owned?'local':'remote', ent:{alive:true}});
  const target = {alive:true,raycast(x,y,z,dx,dy,dz,limit) {
    if (dx<=0) return null;
    const t=(targetX-x)/dx;
    if (t<0 || t>limit || Math.abs(y+t*dy-targetY)>.09 || Math.abs(z+t*dz)>.15) return null;
    return {t,zone:'body',point:point(targetX,y+t*dy,z+t*dz)};
  }};
  R.add({id:2,owner:2,team:1,kind:owned?'remote':'local',ent:target});
  const game = {state:'live',myId:R.me,roster:R,physics:new Physics([cover]),arsenal:{hits:0,heads:0,dealt:0},
    fx:{impact(){},tracer(){}},audio:{whiz(){}},hit:(v,dmg)=>hits.push({v,dmg})};
  const sim = new Ballistics(game);
  const def = {...WEAPONS.ar,gravity:0,dragRate:0,muzzleVel:50};
  const b = sim.fire({owner:1, origin:start,dir:direction, def, tracer:false});
  for(let frame=0;frame<hz && b.on;frame++) sim.update(1/hz);
  return {hits,energy:b.frac,glanced:b.glanced,pens:b.pens,v:point(b.vx,b.vy,b.vz)};
}
test('a reflected round wounds beyond contact, retains less energy, and its visual peer never charges health',()=>{
  const fixture={cover:wall(-100,100,-2,0,-100,100,'metal'),direction:point(1,-.1,0).normalize(),
    start:point(0,.4,0),targetX:8,targetY:.465};
  const first=flyRound(fixture);
  assert.equal(first.glanced,true); assert.equal(first.hits.length,1); assert.equal(first.hits[0].v,2);
  assert.ok(first.energy>0 && first.energy<1);
  assert.ok(Math.abs(first.v.length()**2 / 2500-first.energy)<1e-10);
  assert.ok(first.v.y>0 && first.v.z!==0); assert.ok(first.hits[0].dmg<WEAPONS.ar.dmg);
  for(const hz of [30,120]) {
    const next=flyRound({...fixture,hz}); assert.deepEqual(next.hits,first.hits); assert.equal(next.energy,first.energy);
  }
  const peer=flyRound({...fixture,owned:false}); assert.equal(peer.glanced,true); assert.deepEqual(peer.hits,[]);
});
test('thin-cover exit changes trajectory, spends energy and only the shot owner records the wound',()=>{
  const fixture={cover:wall(2,2.3,0,3,-2,2,'wood'),direction:point(1,0,0),start:point(0,1,0),targetX:4,targetY:1};
  for(const hz of [30,60,120]) {
    const out=flyRound({...fixture,hz});
    assert.equal(out.pens,1); assert.equal(out.glanced,false);
    assert.ok(out.energy>0 && out.energy<1); assert.ok(out.v.y!==0 || out.v.z!==0);
    assert.ok(Math.abs(out.v.length()**2 / 2500-out.energy)<1e-10); assert.equal(out.hits.length,1);
    assert.equal(flyRound({...fixture,hz,owned:false}).hits.length,0);
  }
});


test('a remote clock can retire a frag, while only a current owner message plays its burst', () => {
  const {g,sim,player,booms} = fragWorld(false);
  Object.assign(g,{mode:'duel',mpId:9,round:4});
  const n = sim.spawn(origin, point(0,0,0), 1, null, 8);
  sim.hold(n,player);
  sim.update(GRENADE.fuse + GRENADE.remoteGrace + 1);
  assert.equal(sim.list.length,0);
  assert.deepEqual(booms,[]);
  const msg = {t:'boom',m:9,r:4,id:8,s:1,p:[2,1,4],frag:true};
  assert.equal(playable({...msg,r:3},g),false);
  assert.equal(playable({...msg,m:8},g),false);
  assert.equal(playable(msg,g),true);
  onNetSpecial(g,msg);
  assert.deepEqual(booms,[msg.p]);
  assert.equal(player.hp,undefined);
});

test('a frag samples an intact breakable before the same burst clears the collider', () => {
  const {g,player} = fragWorld(true);
  Object.assign(player.body,body);
  player.chest=v=>v.copy(chest);
  g.physics=new Physics([wall(2,2.2,-2,4,-4,4)]);
  let breaks=0;
  g.destruct={blast(){ breaks++; g.physics=new Physics([]); }};
  const round={radius:GRENADE.radius,dmg:GRENADE.dmg,owner:1,weapon:'grenade',selfMul:1,frag:true};
  blast(g,origin,round);
  assert.equal(breaks,1);
  assert.equal(player.hp,undefined);
  blast(g,origin,round);
  assert.ok(player.hp<100);
});

test('a bot moves away from visible frags regardless of which combatant threw them', () => {
  for(const owner of [1,100,101]) {
    const item={owner,pos:point(2,1,0)};
    const bot={id:100,body:{x:0,y:0,z:0,r:.3,h:1.8},brain:{},senses:{focus:{},visible:false},
      game:{map:{bounds:{minX:-12,maxX:12,minZ:-12,maxZ:12}},time:1,nades:{list:[item]},
        physics:new Physics([wall(-20,20,-2,0,-20,20)])}};
    item.holder=bot;
    assert.equal(nearbyHazard(bot),false);
    item.holder=null;
    assert.equal(nearbyHazard(bot),true);
    assert.ok(bot.escapeX<bot.body.x && bot.escapeUntil>bot.game.time);
    bot.game.physics=new Physics([wall(-20,20,-2,0,-20,20),wall(.8,1.1,0,3,-3,3)]);
    assert.equal(nearbyHazard(bot),false);
  }
});

test('a bot completes its windup and releases the same grenade and remaining fuse', () => {
  const {g,sim,player,sent} = fragWorld(true);
  const bot=Object.assign(player,{game:g,id:1,team:-1,eye:player.eyePos,senses:{}});
  g.time=1;
  const held=bot.heldFrag=sim.prime(bot,bot.id);
  held.goalX=12; held.goalZ=0;
  sim.update(C.botWindup-0.01); stepBotFrag(bot);
  assert.equal(held.holder,bot);
  sim.update(0.02); stepBotFrag(bot);
  assert.equal(held.holder,null);
  assert.equal(bot.heldFrag,null);
  assert.equal(sent[0].id,sent[1].id);
  assert.ok(Math.abs(sent[1].fuse - (GRENADE.fuse-C.botWindup-0.01))<1e-9);
  assert.ok(held.vel.x>0 && held.vel.y>0);
});

test('a held frag cues the touch device and quickens its audible clock in the final second', t => {
  const {g,sim,player,pin} = fragWorld(true);
  const pulses=[];
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{vibrate:ms=>pulses.push(ms)}});
  t.after(()=>{ if(descriptor) Object.defineProperty(globalThis,'navigator',descriptor); else delete globalThis.navigator; });
  g.input.touch=true;
  const ar={game:g,grenades:1,throwLock:0,switchDir:0}, i={hit:()=>true,down:()=>true,touch:true};
  const times=[];
  for(let frame=0;frame<137;frame++){
    const before=pin.length;
    updateFrag(ar,i,player,true);
    if (pin.length>before) times.push(frame/60);
    sim.update(1/60);
  }
  assert.equal(pin[0],'pin');
  assert.equal(pulses.length,pin.length);
  assert.ok(pulses.every(ms=>ms===C.pulseMs));
  assert.ok(Math.abs(times[1]-times[0]-C.pulse)<.02);
  assert.ok(Math.abs(times.at(-1)-times.at(-2)-C.urgentPulse)<.02);
});


// Real-map bot side-lob rebound checks run in test/maps.test.mjs (via test/helpers/map_suites/combat_rules_maps.mjs).
