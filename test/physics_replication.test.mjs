import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import './helpers/map_harness.mjs';
import { packRest, restOwner, unpackRest, validRest } from '../src/corpse_rest.js';
import { DestructState, dxMsg, cleanDx } from '../src/destruct_state.js';
const { cleanMsg, senderOk } = await import('../src/net_validate.js');
const { LooseCones } = await import('../src/loose_cones.js');
const { ContactWorld } = await import('../src/loose_contact.js');

test('replicated broken glass keeps the origin and direction across the wire', () => {
  const state = new DestructState([{kind:'glass',box:{minX:-1,minY:0,minZ:-1,maxX:1,maxY:2,maxZ:1}}]);
  const m = dxMsg(3,0,2,{x:1,y:1.023,z:0},{x:-.866,y:0,z:.5});
  assert.deepEqual(cleanDx(cleanMsg({...m,ts:100}),state),m);
  assert.deepEqual(m.v,[-.87,0,.5]);
  assert.equal(cleanDx({...m,v:[NaN,0,0]},state),null);
  assert.equal(cleanMsg({...m,v:[2,0,0],ts:1}),null);
});

test('a final pose survives JSON at millimetre precision and only its observer may send it', () => {
  const joints=Array.from({length:39},(_,i)=>1+i/40);
  const p=new Vector3(2,.071,-1), q=new Quaternion();
  const a=packRest(joints,p,q), b=[], copy=new Vector3();
  const msg=cleanMsg({t:'rest',ts:1,m:22,l:3,v:7,pose:JSON.parse(JSON.stringify(a))});
  assert.ok(msg);
  unpackRest(msg.pose,b,copy,new Quaternion());
  assert.deepEqual(copy,p);
  assert.ok(b.every((n,i)=>Math.abs(n-joints[i])<.00051));
  const members=[{id:2},{id:7},{id:8}], roster={get:()=>({})};
  assert.equal(restOwner(2,2,members),7);
  assert.equal(senderOk(msg,7,roster,2,'tdm',members),false);
  assert.equal(senderOk(msg,2,roster,2,'tdm',members),true);
  assert.equal(validRest(a.slice(1)),false);
  a[8]=14000;
  assert.equal(validRest(a),false);
});

test('a cone wakes on contact, sleeps on its side, and never enters the cover list', () => {
  const starts=[[0,0]], floor={minX:-20,minZ:-20,minY:-1,maxX:20,maxZ:20,maxY:0};
  const world=new ContactWorld([floor]), scene={contacts:world,game:{roster:{list:[]}}};
  const one=new LooseCones(starts), two=new LooseCones(starts);
  for(const cones of [one,two]) {
    cones.blast(new Vector3(.5,.2,0),{los:()=>false}); assert.equal(cones.bodies[0].active,false);
    cones.shot(-1,.15,0,1,0,0,.6); assert.equal(cones.bodies[0].active,false);
    cones.shot(-1,.15,0,1,0,0,1.2); assert.equal(cones.bodies[0].active,true);
  }
  for(let i=0;i<180;i++) one.update(1/60,scene);
  for(let i=0;i<90;i++) two.update(1/30,scene);
  assert.deepEqual(one.bodies[0].p,two.bodies[0].p);
  assert.equal(one.bodies[0].active,false);
  assert.ok(one.bodies[0].angle>Math.PI/2);
  assert.deepEqual(world.solids,[floor]);
  one.reset();
  one.walk(one.bodies[0],{x:-.1,y:0,z:0,r:.3,vx:2,vz:0});
  assert.ok(one.bodies[0].v.x>0);
});

test('old builds cannot enter a running team match as a joiner or receive a recovery start', async () => {
  const { TeamHostPart } = await import('../src/lobby_host.js');
  const { TeamNetPart } = await import('../src/lobby_net.js');
  const { newLobby, withMember, setLive } = await import('../src/lobby_state.js');
  const { BUILD } = await import('../src/lobby.js');
  const old = BUILD + '-old';
  const g = Object.assign(new TeamHostPart(), {
    lobby: setLive(withMember(newLobby(), {id:2, ver:old}), true), isHost:true,
    roster:{get:()=>null}, _tdmLive:()=>true, _lobbySet(next) { this.lobby = next; },
    _tdmAdd:assert.fail, net:{send:assert.fail},
  });
  g._hostWant(2, {ver:old});
  g._tdmSendStart(2);
  g.roster.get = () => ({id:2});
  g._tdmSendStart(2);
  let notice = '';
  const guest = {lobby:g.lobby, net:{hostId:2}, hud:{toast:s=>notice=s}, teamStart:assert.fail};
  await TeamNetPart.prototype._tdmStartMsg.call(guest, {id:5});
  assert.match(notice, /Different game versions/);
});

test('the production frag keeps its fuse and contact path across render rates', async () => {
  const { Grenades } = await import('../src/grenades.js');
  const { Object3D } = await import('three');
  const { GRENADE } = await import('../src/config.js');
  const { CONTACT } = await import('../src/config_contacts.js');
  const { resetContact } = await import('../src/loose_contact.js');
  function run(hz, surface) {
    const floor = {minX:-20,minZ:-20,minY:-2,maxX:20,maxY:-1,maxZ:20,surface};
    let sounds = 0;
    const game = {fx:{contacts:new ContactWorld([floor])}, audio:{bounce:()=>sounds++},
      distTo:()=>0,panTo:()=>0,noise:()=>{}};
    const sim = new Grenades(game);
    const n = {pos:new Vector3(0,0,0),vel:new Vector3(2,0,0),mesh:new Object3D(),
      fuse:GRENADE.fuse,spin:new Vector3(1,1,1),rule:{gravity:GRENADE.gravity,bounce:GRENADE.restitution,
        slide:GRENADE.friction,sleep:CONTACT.grenadeSleep,roll:CONTACT.rollLoss}};
    resetContact(n);
    let frames = 0;
    while (!sim._tick(n,1/hz)) assert.ok(++frames < 10*hz);
    assert.ok(Math.abs((frames+1)/hz-GRENADE.fuse) <= 1/hz + CONTACT.step);
    assert.ok(n.still && n.bounced && sounds > 0);
    assert.ok(n.pos.y < 0, 'settled on the actual floor below world zero');
    assert.equal(n.spin.length(),0);
    return n.pos.toArray();
  }
  assert.deepEqual(run(30,'metal'),run(120,'metal'));
  assert.ok(run(60,'dirt')[0] < run(60,'metal')[0]);
});
