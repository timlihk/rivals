import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER } from '../src/config.js';
import { STAIR } from '../src/config_move.js';
import { Physics } from '../src/physics.js';
import { stairFlight, stairHeight, treadHeight, stairPace, stairStride, stairFoot, stairRunSound, flightAt } from '../src/stair_motion.js';

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' vs '+b);
const f = stairFlight(0,0,0,1,0,3,24,6.4/24,4/24);
const stance = x => ({x,y:stairHeight(f,x),z:0,r:PLAYER.radius,h:PLAYER.height,onGround:true,stair:f});

test('the stair joins the existing floors and controls only motion across treads', () => {
  near(stairHeight(f,-f.going),0);
  near(stairHeight(f,f.length),4);
  const b=stance(3);
  near(stairPace(b,0,1,false,PLAYER.walk),1);
  for (const [flat,sprint] of [[1,false],[4.2,false],[7,true]]) {
    near(stairPace(b,1,0,sprint,flat),.55);
    near(stairPace(b,-1,0,sprint,flat),.60);
  }
  for (const sprint of [false,true]) for (const dir of [-1,1]) {
    const flat = sprint ? PLAYER.sprint : PLAYER.walk;
    const pace = body => flat*stairPace(body,dir,0,sprint,flat);
    const speed = pace(b);
    assert.ok(sprint ? speed >= 3.8 && speed <= 4.2 : speed >= 2.3 && speed <= 2.6);
    near(pace({...b,stair:{...f,going:f.going*1.5}}),speed);
    assert.ok(dir < 0 || speed < flat*stairPace(b,-1,0,sprint,flat));
    for (const end of [0,f.length]) {
      const out = end ? 1 : -1;
      near(pace(stance(end)),speed);
      near(pace(stance(end+out*STAIR.approach)),flat);
      // The target speed and its slope match both ends of the approach.
      const eps = 1e-4;
      assert.ok(Math.abs(pace(stance(end+out*eps))-speed) < eps*eps*10);
      assert.ok(Math.abs(pace(stance(end+out*(STAIR.approach-eps)))-flat) < eps*eps*10);
    }
  }
  assert.equal(flightAt([f],{...b,z:2},{maxY:2}),null);
  assert.equal(flightAt([f],b,{maxY:0}),null);
  assert.equal(flightAt([f],stance(-0.2),{maxY:0.2}),null);
});

test('measured travel chooses the same stair contact spacing at walk and sprint, with separate sound', () => {
  for (const dir of [-1,1]) for (const [speed,treads,run] of [[.8,1,false],[2.4,2,false],[4,2,true]]) {
    near(stairStride(f,dir*speed,0,speed,2,1),treads*f.going);
    near(stairStride(f,dir*speed,0,speed,2,0),2);
    near(stairStride(f,0,speed,speed,2,1),2);
    assert.equal(stairRunSound(f,dir*speed,0,5.2), run);
  }
});

test('every planted foot stays at one tread centre for its stance in either direction', () => {
  for (const vx of [-4,-2.4,-0.8,0.8,2.4,4]) {
    const previous=[null,null], ankle=.09;
    let contacts=0, lastStrike=null;
    for(let i=0;i<240;i++) {
      const x=1+(vx>0?i:240-i)*.017, centre=stance(x);
      for(let side=0;side<2;side++) {
        const foot={x,y:centre.y+ankle,z:side?.1:-.1};
        if(stairFoot(f,centre,foot,side,vx,0,ankle,false)) {
          near(foot.y,treadHeight(f,foot.x)+ankle);
          near(foot.x/f.going-.5,Math.round(foot.x/f.going-.5));
          if(previous[side]!==null) near(foot.x,previous[side]);
          else {
            const spacing = Math.abs(vx) < 1 ? f.going : 2*f.going;
            if (lastStrike !== null) near(foot.x-lastStrike, Math.sign(vx)*spacing);
            lastStrike=foot.x;
            contacts++;
          }
          previous[side]=foot.x;
        } else {
          assert.ok(foot.y >= treadHeight(f,foot.x)+ankle-1e-7);
          previous[side]=null;
        }
      }
    }
    assert.ok(contacts>=7);
  }
});

test('continuous eye and contact through landings at 30, 60 and mixed frame intervals; a jump detaches', () => {
  const solids=[{minX:-5,maxX:f.length,minY:-1,maxY:0,minZ:-2,maxZ:2},
    {minX:f.length,maxX:15,minY:-1,maxY:4,minZ:-2,maxZ:2}];
  for(let i=0;i<24;i++)solids.push({minX:i*f.going,maxX:(i+1)*f.going,minY:0,maxY:(i+1)*f.rise,minZ:-1.5,maxZ:1.5,stair:f});
  const phys=new Physics(solids);
  for(const dts of [[1/30],[1/60],[.012,.041,1/60]]) for(const vx of [-STAIR.runDown,-STAIR.walkDown,STAIR.walkUp,STAIR.runUp]) {
    const dir=Math.sign(vx);
    const b=stance(dir>0?-1:f.length+1),view={y:b.y,v:0};
    b.vx=vx; b.vz=b.vy=0;
    for(let i=0;i<500;i++){
      const dt=dts[i%dts.length],old=view.y;
      b.vy-=PLAYER.gravity*dt;phys.move(b,dt,PLAYER.stepHeight,view);
      assert.ok(b.onGround && !b.hitWall && !b.landSpeed);
      assert.ok(Math.abs(view.y-old)<Math.abs(vx)*dt);
      if(dir>0?b.x>f.length+.8:b.x<-.8)break;
    }
    assert.ok(dir>0?b.x>f.length+.8:b.x<-.8);
    b.vy=PLAYER.jumpVel;phys.move(b,1/60,PLAYER.stepHeight,view);
    assert.ok(!b.onGround && !b.stair);
  }
});

test('the stair firing eye, head and upper hit volume follow the same posed height', async () => {
  const { Player } = await import('../src/player.js');
  const { Vector3 } = await import('three');
  const p = new Player({physics:new Physics([])});
  p.reset(2,2,0,0);
  Object.assign(p.body, {onGround:true,stair:f});
  p.groundView.y = 1.72;
  p.stepLag = p.groundView.y - p.body.y;
  const point = new Vector3();
  near(p.eyePos(point).y,1.72+PLAYER.eye);
  near(p.head(point).y,1.72+PLAYER.eye+.05);
  const y = 1.72+p.body.h-.05;
  assert.equal(p.raycast(0,y,0,1,0,0,4).zone,'head');
  assert.equal(p.raycast(0,y+.15,0,1,0,0,4),null);
});
