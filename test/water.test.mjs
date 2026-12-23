import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three';
import './helpers/map_harness.mjs';
import { Water } from '../src/water.js';
import { Ballistics } from '../src/ballistics.js';
import { WEAPONS } from '../src/config.js';
import { ContactWorld, contactTick, resetContact } from '../src/loose_contact.js';
import { CONTACT } from '../src/config_contacts.js';
import { sampleBurst } from '../src/frag_exposure.js';

// Real-map water checks run in test/maps.test.mjs via test/helpers/map_suites/water_maps.mjs.
const air = { raycast: () => false };
const near = (actual, expected, tol=1e-5) =>
  assert.ok(Math.abs(actual-expected)<tol, `expected ${expected}, received ${actual}`);

function shoot(water, physics, x,y,z, dx,dy,dz, dt=.012) {
  const impacts = [];
  const fx = { water, impact(p,nx,ny,nz,material,big,solid,flight) { impacts.push({ x:p.x, y:p.y, z:p.z, material, depth:flight?.waterDepth }); } };
  const ball = new Ballistics({ fx, physics, roster:{ rayHit:()=>null, isMine:()=>true } });
  const b=ball.fire({ origin:{x,y,z}, dir:new Vector3(dx,dy,dz).normalize(), def:WEAPONS.ar, tracer:false });
  ball.update(dt);
  return { b, impacts, splashes:impacts.filter(h=>h.material==='water') };
}

function square(depth=Infinity) {
  const mat=new MeshStandardMaterial(); mat.userData.waterSurface=true; mat.userData.waterDepth=depth;
  return new Mesh(new PlaneGeometry(4,4).rotateX(-Math.PI/2),mat);
}

test('sloped, transformed water in a nested group clips the swept entry and the far edge',()=>{
  const root=new Group(), parent=new Group(), mesh=square(.1);
  root.add(parent); parent.add(mesh); parent.position.set(10,2,-4); mesh.rotation.z=Math.atan(.5);
  const water=new Water(root);
  const slope=water.cast(11,4,-4,0,-1,0,4);
  near(slope.start,1.5); near(slope.end,1.6);
  const oblique=shoot(water,air,9,2.5,-4,1,-.5,0,.004);
  assert.equal(oblique.splashes.length,1);
  near(oblique.splashes[0].x,10,.001); near(oblique.splashes[0].y,2,.001);
  assert.ok(oblique.b.on && oblique.b.frac<1);
  assert.equal(water.cast(12,4,-4,0,-1,0,6),null);
});

test('wet distance crosses triangle seams, ends at the bank and accumulates across disconnected patches',()=>{
  const root=new Group();
  for(const x of [-3,3]) { const mesh=square(.3); mesh.position.x=x; root.add(mesh); }
  const water=new Water(root);
  near(water.path(-6,-.1,0,1,0,0,12),8);
  near(water.path(-6,.1,0,1,0,0,12),0);
  const b=shoot(water,air,-1.1,-.1,0,1,0,0,.001).b;
  assert.ok(b.on && b.x > -1);
  near(b.frac,.81,.01);
});

test('a single underwater chord can cross both sides of an island', () => {
  const root = new Group(), sea = square(), island = square();
  sea.scale.set(4,1,4);
  sea.material.userData.sea = { minX:20, maxX:24, minZ:20, maxZ:24, y:2 };
  island.material.userData = { seabed:true };
  island.position.y = 1;
  root.add(sea,island);
  const water = new Water(root);
  near(water.path(-5,-.1,0,1,0,0,10),6);
  assert.equal(water.entry,Infinity);
  near(water.path(0,-.1,0,1,0,0,5),3);
  assert.equal(water.cast(0,1.1,0,0,-1,0,3),null);
});

test('fragments lose their direct damage share only along submerged paths',()=>{
  const water=new Water(square()), physics={ los:()=>true, boxFree:()=>true };
  const hit=x=>sampleBurst(physics,{x,y:1,z:0},{x,y:-2,z:0},{y:-2.5,h:1,r:.2},10,{},water);
  const wet=hit(0), dry=hit(4);
  assert.equal(wet.pressure,dry.pressure);
  assert.ok(wet.damage>0 && wet.damage<dry.damage*.25);
});

test('a thrown grenade, chip or casing reports its swept entry before a same-tick floor bounce',()=>{
  const floor={minX:-5,maxX:5,minZ:-5,maxZ:5,minY:-1,maxY:-.04};
  const world=new ContactWorld([floor]); world.water=new Water(square(.04));
  for (const rule of [CONTACT.case,CONTACT.debris,{bounce:.4,slide:.7,sleep:.18}]) for(const x of [0,4]) {
    const b={}, p=new Vector3(x,.14,0), v=new Vector3(3,-15,0);
    resetContact(b); contactTick(b,world,p,v,.02,rule);
    assert.equal(b.contact,floor);
    assert.equal(b.splash,x===0);
    if(b.splash) { near(b.splashY,0); near(b.splashX,3*.12/(15+CONTACT.gravity*CONTACT.step)); }
  }
});

test('body contacts win in air, receive reduced damage in water and lose hits beyond it', () => {
  const water = new Water(square());
  function targetAt(y) {
    const hits = [], splashes = [], target = { id: 9, kind: 'local' };
    const roster = {
      isMine: () => true,
      rayHit(owner, x, eye, z, dx, dy, dz, max) {
        const t = (y - eye) / dy;
        return t >= 0 && t <= max ? { t, c: target, zone: 'body', point: { x, y, z } } : null;
      },
    };
    const ball = new Ballistics({
      physics: air, roster, hit: (id, damage) => hits.push(damage),
      fx: { water, impact: (p, nx, ny, nz, material) => splashes.push(material) },
    });
    ball.fire({ origin: {x:0,y:1,z:0}, dir: {x:0,y:-1,z:0}, def: WEAPONS.ar, tracer: false });
    ball.update(.03);
    return { hits, splashes };
  }
  const above = targetAt(.4), below = targetAt(-.5), deep = targetAt(-1.2);
  assert.deepEqual(above.splashes, []);
  assert.deepEqual(below.splashes, ['water']);
  assert.equal(below.hits.length, 1);
  near(below.hits[0] / above.hits[0], .25, .005);
  assert.deepEqual(deep.hits, []);
});

test('changing maps replaces casing and debris contacts and preserves dry landings', async () => {
  const { FX } = await import('../src/fx.js');
  const { Physics } = await import('../src/physics.js');
  const { Scene, Color } = await import('three');
  const game = { world: square(), qualityLevel:'medium' }, scene = new Scene();
  const ph = new Physics([]), fx = new FX(scene, {}, {scorch:null}, ph, game);
  const splashes = [];
  fx.tinySplash = (x,y,z) => splashes.push([x,y,z]);
  const drop = () => {
    const pos = new Vector3(0,.1,0), vel = new Vector3(0,-10,0);
    const casing = fx.casings.eject('rifle',pos,vel);
    fx.addDebris(pos,vel,new Vector3(.04,.04,.04),new Color(),1,-5);
    fx.update(CONTACT.step);
    return casing.on;
  };
  assert.equal(drop(),false);
  assert.equal(splashes.length,2);
  for (const [x,y,z] of splashes) { near(x,0); near(y,0); near(z,0); }
  game.world = new Group(); fx.physics = ph;
  assert.equal(drop(),true);
  assert.equal(splashes.length,2);
});

test('a grenade keeps its fuse after entry, and its underwater burst splashes above the detonation', async () => {
  const { Grenades } = await import('../src/grenades.js');
  const { blast } = await import('../src/blast.js');
  const water = new Water(square()), contacts = new ContactWorld([]);
  contacts.water = water;
  const splashes = [], fx = {
    water, contacts, explosion() {},
    impact(pos,nx,ny,nz,tag) { assert.equal(tag,'water'); splashes.push(pos.clone()); },
  };
  const game = { fx, player:{}, physics:{los:()=>true}, roster:{isMine:()=>false},
    audio:{explosion(){}}, distTo:()=>0, panTo:()=>0 };
  const nade = new Grenades(game);
  const n = { pos:new Vector3(0,.15,0), vel:new Vector3(0,-12,0), spin:new Vector3(),
    mesh:new Group(), rule:CONTACT.debris, fuse:1 };
  resetContact(n);
  assert.equal(nade._tick(n,CONTACT.step),false);
  near(n.fuse,1-CONTACT.step);
  assert.equal(splashes.length,1);
  near(splashes[0].y,0);
  const burst = x => blast(game,new Vector3(x,-.2,0),{radius:2,frag:true});
  burst(0);
  assert.equal(splashes.length,2);
  near(splashes[1].y,0);
  burst(4);
  assert.equal(splashes.length,2);
  // A launcher round crossing the surface in this tick may hit a nearer actor first.
  game.roster.isMine = () => true;
  for (const [height, count] of [[.14, 2], [.02, 3]]) {
    game.roster.rayHit = () => ({ point:new Vector3(0,height,0) });
    n.def = {}; n.pos.set(0,.15,0); n.vel.set(0,-12,0);
    resetContact(n);
    assert.equal(nade._tick(n,CONTACT.step),true);
    assert.equal(splashes.length,count);
  }
});

test('burst visuals choose exposed local water, dry ground, or the submerged blast handler', async () => {
  const { fragBurst } = await import('../src/fx_blast.js');
  const floor = { surface:'concrete', maxY:-.5 };
  const fx = {
    water:new Water(square()), blastFloor:() => floor, sourceWind:() => 0,
    particles:{ spawn() {} }, flash() {}, addDebris() {},
  };
  function burstAt(x,y) {
    const contacts = [];
    fx.impact = (p,nx,ny,nz,material) => contacts.push([material,p.y]);
    fx.scorchFloor = (p,surface) => contacts.push(['scorch',surface.maxY]);
    fragBurst(fx,new Vector3(x,y,0));
    return contacts;
  }
  assert.deepEqual(burstAt(0,.1), [['water',0]]);
  assert.deepEqual(burstAt(3,.1), [['scorch',-.5]]);
  assert.deepEqual(burstAt(0,-.15), []);
  floor.maxY = .05;
  assert.deepEqual(burstAt(0,.1), [['scorch',.05]]);
});
