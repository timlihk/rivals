// Exercise the real collider solver with the same gravity/step inputs as Player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { PLAYER as P } from '../src/config.js';
import { followHeight } from '../src/ground_follow.js';

const box = (minX,maxX,maxY,minY=-2) => ({minX,maxX,minY,maxY,minZ:-3,maxZ:3});
const floor = box(-100,100,0);
const body = (x,y) => ({x,y,z:0,r:P.radius,h:P.height,vx:0,vy:0,vz:0,onGround:true});
const clocks=[[1/60],[1/30],[1/60,0.04,0.012,1/30]];
function walk(phys,b,clock,velocity,seconds,visit) {
  for(let i=0,t=0;t<seconds-1e-9;i++){
    const dt=Math.min(clock[i%clock.length],seconds-t);
    b.vx=velocity;b.vy-=P.gravity*dt;phys.move(b,dt,P.stepHeight);
    visit?.(b,dt);t+=dt;
  }
}

for(const [rise,run] of [[0.15,0.38],[0.2,0.28],[0.345,0.45]]){
  test('continuous contact on both sides of a crest '+rise+'/'+run,()=>{
    const n=14, solids=[floor];
    for(let i=0;i<n*2-1;i++) solids.push(box(i*run-0.015,(i+1)*run+0.015,Math.min(i+1,2*n-1-i)*rise));
    for(const clock of clocks){
      const b=body(-0.5,0),phys=new Physics(solids);
      walk(phys,b,clock,P.sprint,(2*n*run+1)/P.sprint,()=>{
        assert.ok(b.onGround);assert.equal(b.vy,0);assert.equal(b.landSpeed,0);
        assert.equal(b.hitWall,false);assert.ok(phys.boxFree(b.x,b.y,b.z,b.r,b.h));
      });
      assert.ok(Math.abs(b.y)<0.002);
    }
  });
}

test('jump and genuine drop clear contact; deleted deck cannot support a player',()=>{
  const platform=box(-3,0,5),phys=new Physics([floor,platform]),b=body(0,5);
  b.onGround=false;b.vy=P.jumpVel;
  walk(phys,b,[1/60],0,1/60,()=>assert.ok(b.y>5 && !b.onGround));
  phys.solids.pop();
  let landing=0;
  walk(phys,b,[1/60],0,2,()=>{landing=Math.max(landing,b.landSpeed);});
  assert.ok(b.onGround && b.y===0 && landing>13);
});

test('live support height follows platform motion and a low ceiling blocks step-up',()=>{
  const platform=box(-3,3,1),phys=new Physics([floor,platform]),b=body(0,1);
  walk(phys,b,[1/60],0,1/60);platform.maxY=0.78;
  walk(phys,b,[1/60],0,1/60);assert.ok(b.onGround && Math.abs(b.y-0.78)<0.002);
  const roof=box(-1,4,2.1,1.9);
  const low=new Physics([floor,box(0,3,0.24),roof]), walker=body(-1,0);
  walk(low,walker,[1/30],5,0.4);
  assert.ok(walker.hitWall && walker.x<0 && walker.y===0);
});

test('a steep tread sequence slides downhill from rest; a solitary kerb stays walkable',()=>{
  const phys=new Physics([floor,...Array.from({length:18},(_,i)=>box(0.15*i,0.15*(i+1),0.26*(i+1)))]);
  const b=body(1.5,0.26*13),start=b.x;
  walk(phys,b,[1/60],0,0.55);assert.ok(b.x<start-0.35 && b.y<0.26*13);
  const single=body(-1,0);
  walk(new Physics([floor,box(0,0.15,0.3)]),single,[1/30],3,0.8);
  assert.ok(single.x>1 && single.y===0);
});

test('critical step response agrees at 30/60/mixed, caps lag and resets on jump/teleport',()=>{
  for(const clock of clocks){
    const s={};followHeight(s,1,false,0);
    let t=0,y;
    for(let i=0;t<0.1-1e-9;i++){const dt=Math.min(clock[i%clock.length],0.1-t);
      y=followHeight(s,1.2,true,dt);assert.ok(y>=1 && y<=1.2);t+=dt;
    }
    assert.ok(y>1.175 && y<1.198);
    assert.ok(2-followHeight(s,2,true,1/60)<=0.250001);
    assert.equal(followHeight(s,3,false,1/30),3);
  }
});

test('an auto-vault candidate across narrow walkable treads can be walked; a rail cannot',()=>{
  const b=body(-0.6,0), plan={dirX:1,dirZ:0,length:2};
  const steps=[floor,box(0,0.38,0.25),box(0.38,0.76,0.5),box(0.76,2.3,0.75)];
  assert.ok(new Physics(steps).walkablePath(b,plan,P.stepHeight));
  assert.equal(new Physics([floor,box(0,0.3,0.85)]).walkablePath(b,plan,P.stepHeight),false);
  assert.deepEqual(b,body(-0.6,0));
});

test('30 Hz and 60 Hz walk the same ramp with matching eye samples',()=>{
  const ramp=new Physics([floor,...Array.from({length:35},(_,i)=>box(i*0.38,(i+1)*0.38,0.15*(i+1)))]);
  const capture=hz=>{
    const b=body(-0.5,0),view={y:0,v:0},samples=[];
    for(let i=0;i<hz;i++) {
      b.vx=P.sprint;b.vy-=P.gravity/hz;
      ramp.move(b,1/hz,P.stepHeight,view);
      if((i+1)%(hz/30)===0)samples.push([b.x,b.y,view.y]);
    }
    return samples;
  };
  const a=capture(30),b=capture(60);
  for(let i=0;i<a.length;i++)for(let j=0;j<3;j++)assert.ok(Math.abs(a[i][j]-b[i][j])<0.002);
});

test('aimed camera and firing eye agree under a low ceiling on a descending step',async()=>{
  const {Player}=await import('../src/player.js');
  const {PerspectiveCamera,Vector3}=await import('three');
  const physics=new Physics([floor,box(-2,2,2.1,1.81)]);
  const p=new Player({physics}),cam=new PerspectiveCamera();
  p.reset(0,0,0,0);p.ads=1;p.stepLag=0.24;
  p.applyCamera(cam,{fov:80},0);
  assert.ok(cam.position.y<1.81);
  assert.equal(p.eyePos(new Vector3()).y,cam.position.y);
});

test('a 35 cm threshold starts moving the eye before the feet reach its face',()=>{
  const physics=new Physics([floor,box(0,4,0.35)]);
  const b=body(-1,0),view={y:0,v:0};
  let beforeContact=0,previous=0,peak=0;
  for(let i=0;i<48;i++){
    b.vx=P.crouch;b.vy-=P.gravity/60;physics.move(b,1/60,P.stepHeight,view);
    if(b.y===0)beforeContact=Math.max(beforeContact,view.y);
    peak=Math.max(peak,Math.abs(view.y-previous));previous=view.y;
  }
  assert.ok(beforeContact>0.04 && peak<0.08,JSON.stringify({beforeContact,peak}));
});

test('a low rising platform stays above the floor, then releases its rider when removed', () => {
  const deck = box(-2, 2, 0.12), physics = new Physics([floor, deck]), rider = body(0, 0.12);
  walk(physics, rider, [1/60], 0, 1/60);
  deck.maxY = 0.18;
  walk(physics, rider, [1/60], 0, 1/60);
  assert.equal(rider.y, deck.maxY);
  assert.equal(rider.support, deck);
  physics.solids.pop();
  walk(physics, rider, [1/60], 0, 1/60);
  assert.equal(rider.y, floor.maxY);
  assert.equal(rider.support, floor);
});
