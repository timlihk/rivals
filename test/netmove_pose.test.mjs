import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Object3D, Vector3 } from 'three';
import { encodeMove, decodeMove, sampleMove, NEUTRAL_MOVE } from '../src/move_net.js';
import { cleanMsg } from '../src/net_validate.js';
import { SnapBuffer } from '../src/net_interp.js';
import { NET } from '../src/config_net.js';
import { LEAN_MOVE } from '../src/move_lean.js';
import { leanSpine, gripSurface, traverseWeights, plantHand } from '../src/soldier_traverse.js';
import { Stamina } from '../src/stamina.js';
import { STAMINA } from '../src/config.js';
import { Player } from '../src/player.js';

const st = { t:'st', x:0,y:0,z:0,yaw:0,w:'ar',l:1,ts:1000 };
test('duel states and bot bundle entries reject hostile and reserved bytes, including explicit null', () => {
  for (const mv of [null, NaN, Infinity, 0.1, -1, 256, 19, 255, '8', {}, []]) {
    assert.equal(cleanMsg({...st,mv}),null);
    const bundle=cleanMsg({t:'S',ts:1000,a:[{...st,i:100,mv},{...st,i:101}]});
    assert.deepEqual(bundle.a.map(e=>[e.i,e.mv]),[[101,NEUTRAL_MOVE]]);
  }
});
test('first snapshot after joining or respawning reproduces the action, including phase zero', () => {
  const buffer=new SnapBuffer(NET);
  for (const kind of ['vault','mantle']) for(const phase of [0,.3,.7,1]) {
    buffer.reset(false);
    const mv=encodeMove(0,phase,kind);
    buffer.push(cleanMsg({...st,mv}),1050);
    const pose=decodeMove(buffer.sample(1050,{}).mv);
    assert.equal(pose.kind,kind);assert.ok(Math.abs(pose.vaultPhase-phase)<=1/14);
  }
  assert.equal(decodeMove(cleanMsg(st).mv).lean,0);
  assert.equal(decodeMove(cleanMsg({...st,mv:0}).mv).lean,-1);
});
test('pose samples interpolate within an action, retain the old kind across a transition', () => {
  const out={};
  assert.equal(sampleMove(encodeMove(-1,0),encodeMove(1,0),.25,out),out);
  assert.equal(out.lean,-.5);
  sampleMove(encodeMove(0,0,'mantle'),encodeMove(0,1,'mantle'),.5,out);
  assert.equal(out.vaultPhase,.5);
  sampleMove(encodeMove(0,.3,'vault'),NEUTRAL_MOVE,.95,out);
  assert.equal(out.kind,'vault');assert.equal(out.vaultPhase,2/7);
});
test('bone-mounted head centre follows eye for left and right leans, crouch and arbitrary world yaw', () => {
  for(const yaw of [0,1.2,-2.4,Math.PI]) for(const eye of [1.02,1.64]) for(const lean of [-1,-.38,.38,1]) {
    const root=new Group(),spine=new Object3D(),head=new Object3D();
    root.position.set(3,1,-4);root.rotation.y=yaw;root.scale.setScalar(.95);
    root.add(spine);spine.add(head);spine.position.y=eye-.5;head.position.set(.05,.52,-.08);
    const rig={root,chest:[spine],hits:[head]}, decoded=decodeMove(encodeMove(lean,0));
    leanSpine(rig,decoded.lean,eye,new Vector3());
    const camera=root.position.clone().add(new Vector3(Math.cos(yaw)*lean*LEAN_MOVE.dist,eye-Math.abs(lean)*LEAN_MOVE.drop,-Math.sin(yaw)*lean*LEAN_MOVE.dist));
    assert.ok(head.getWorldPosition(new Vector3()).distanceTo(camera)<.027);
  }
});
test('plant targets lie on the near top of a corner even when the opposite hand is over its edge', () => {
  const surface={minX:-1,maxX:.1,minZ:-1,maxZ:-.5,minY:0,maxY:.8};
  const move={kind:'vault',grip:{}};
  gripSurface([surface],{x:0,y:0,z:0},0,0,'vault',move.grip);
  assert.equal(move.grip.surface,surface);
  traverseWeights(.4,false,move);
  for(const sign of [-1,1]){
    const v=plantHand(null,{sign},move,new Vector3());
    assert.ok(v.x>=surface.minX && v.x<=surface.maxX);
    assert.ok(v.z>=surface.minZ && v.z<=surface.maxZ);
    assert.ok(Math.abs(v.y-surface.maxY)<.04);
  }
  assert.ok(traverseWeights(.4,true,{}).hang>.9,'a mantle hangs from its hands beside the ledge');
  assert.ok(traverseWeights(.97,true,{}).fold<.02,'mantle ends upright over the planted foot');
  assert.ok(traverseWeights(.3,false,{}).fold>1,'a vault folds over its hands');
  assert.equal(traverseWeights(.85,false,{}).fold,0,'and comes down upright');
});
test('local hit query follows the lean and leaves the former standing head position clear', () => {
  const p=new Player({}); p.lean=1; p.leanX=LEAN_MOVE.dist;p.leanState.drop=LEAN_MOVE.drop;
  assert.equal(p.raycast(0,1.65,1,0,0,-1,2),null);
  assert.equal(p.raycast(p.leanX,1.65,1,0,0,-1,2)?.zone,'head');
});
test('touch scoped sway is 0.6 of mouse at matched stamina, stance and hold phase', () => {
  const m=new Stamina(STAMINA),t=new Stamina(STAMINA);
  for(let i=0;i<420;i++){
    for(const [s,touch] of [[m,false],[t,true]]) s.update(1/60,false,i>=70 && i<340,'stand',0,touch);
    for(const k of ['ampMrad','xMrad','yMrad']) assert.ok(Math.abs(t.sway[k]-.6*m.sway[k])<1e-12);
    assert.equal(t.sway.breath,m.sway.breath);
  }
});
