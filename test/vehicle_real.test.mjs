// Exercise the real binary loader. Only replace esbuild's binary module import with a Node fs read.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import meta from '../assets/vehicles/vehicles.json' with { type: 'json' };
import { fitBounds, CORNERS } from '../src/vehicle_real_geometry.js';
import { CLEAN } from '../src/vehicle_look.js';

registerHooks({ load(url, ctx, next) {
  if (!url.endsWith('.glb')) return next(url, ctx);
  return { shortCircuit: true, format: 'module', source:
    'import fs from "node:fs"; export default fs.readFileSync(new URL(import.meta.url));' };
} });
const { preloadRealVehicle, vehicleParts, realVehicleParts, placeVehicle, boxTruck } = await import('../src/vehicle_real.js');
const { vehicleMaterials } = await import('../src/vehicle_paint.js');
const kinds = ['sedan','hatch','estate','pickup','van','boxtruck'];
const rgb = [0.5, 0.035, 0.035], quick = { budgetMs: 1, schedule: async () => {} };
const builder = () => ({ build: () => new THREE.Group(), collider(...args) { this.bounds = args; } });
const dimensions = (box) => { const s = box.getSize(new THREE.Vector3()); return [s.x,s.z,s.y]; };

test('fit recentres an asymmetric import, grounds it, preserves aspect and never enlarges', () => {
  const b = new THREE.Box3(new THREE.Vector3(-1,3,-3),new THREE.Vector3(7,5,1));
  const f = fitBounds(b,[6,2,4]);
  assert.equal(f.scale,0.5);
  assert.deepEqual(f.bounds.min.toArray(),[-2,0,-1]);
  assert.deepEqual(f.bounds.max.toArray(),[2,1,1]);
  assert.equal(fitBounds(b,[10,5,3]).scale,1);
});

for (const kind of kinds) test(kind + ' decoded GLB, metadata, kit LODs and collision envelope', async () => {
  const data = meta[kind], bytes = fs.readFileSync(new URL('../assets/vehicles/' + data.file, import.meta.url));
  assert.equal(data.bytes,bytes.length);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  const json = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  for (const ext of ['EXT_meshopt_compression','KHR_mesh_quantization']) assert.ok(json.extensionsRequired.includes(ext));
  assert.equal(data.key,kind);
  assert.ok(data.scale>0 && data.tyre.r>0 && data.axles[0]>0 && data.axles[1]<0);
  for (const c of CORNERS) assert.ok(data.wheels['wheel_'+c].center.every(Number.isFinite));
  assert.equal(data.source.license,'CC Attribution');
  const request = preloadRealVehicle(kind,quick);
  assert.equal(request,preloadRealVehicle(kind,quick));
  const m = await request;
  const box = kind==='boxtruck' ? [6.06,2.44,2.59] : kind==='van' ? [4.7,1.8,1.9] : [4.4,1.84,1.46];
  assert.deepEqual(data.fit.box,box);
  dimensions(m.fit.source).forEach((n,i) => assert.ok(Math.abs(n-data.size[i])<0.03,'source bounds incl. plates'));
  dimensions(m.fit.bounds).forEach((n,i) => assert.ok(n<=box[i]+1e-6));
  assert.equal(m.fit.bounds.min.y,0);
  for (const [i,corner] of CORNERS.entries()) {
    const w=m.wheels[corner];
    assert.ok(Math.abs(w.center.x-m.spec.axles[i>>1])<.02);
    assert.ok(Math.abs(w.r-m.spec.tyre.r)<.015);
    assert.equal(w.center.z>0,!!(i%2));
  }
  assert.deepEqual([...m.panes.keys()].sort(),data.glass.map(k=>data.ids.glass[k]).sort());
  for (const level of Object.values(m.levels)) {
    assert.deepEqual([...new Set(level.window.ids)].filter(Boolean).sort(),[...m.panes.keys()].sort());
    assert.deepEqual([...new Set(level.trim.ids)].sort(),[0,1,2,3,4]);
  }
  const b=builder(), M={};
  for (const lite of [false,true]) placeVehicle(b,M,m.spec,0,0,0,rgb,CLEAN,{lite});
  const envelope=new THREE.Box3(new THREE.Vector3(-box[0]/2,-1e-6,-box[1]/2),new THREE.Vector3(box[0]/2,box[2]+1e-6,box[1]/2));
  for (const v of b.build().userData.vehicles) for (const g of Object.values(v.sets.shadow)) {
    g.computeBoundingBox(); assert.ok(envelope.containsBox(g.boundingBox),'inset caster inside collider');
  }
  for (const lod of ['near','far','mid','shadow']) {
    const P = realVehicleParts(m.spec,rgb,CLEAN,lod);
    assert.deepEqual(Object.keys(P),['paint','trim','glass','plate','tyre']);
    assert.equal(P.plate.length,Number(lod==='near'||lod==='mid'));
    const box3 = new THREE.Box3();
    for (const [k,geos] of Object.entries(P)) for (const g of geos) {
      const a = g.attributes;
      assert.ok(g.index.count && a.normal.count===a.position.count);
      assert.deepEqual(Object.keys(a).sort(),(k==='plate'?['normal','position','uv']:['aux','color','normal','position']).sort());
      g.computeBoundingBox(); box3.union(g.boundingBox);
      for (let i=0;i<a.normal.count;i++) {
        const len=Math.hypot(a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i));
        assert.ok(Math.abs(len-1)<0.003,'unit normals: '+len);
      }
    }
    assert.ok(m.fit.bounds.clone().expandByScalar(1e-5).containsBox(box3));
    if (lod==='shadow') assert.ok(P.paint[0].index.count/3<160);
  }
});

test('addressing survives batch packing, mixed LODs and shared mirror-twin geometry', async () => {
  const m = await preloadRealVehicle('estate',quick), b=builder(), M={};
  const a=placeVehicle(b,M,m.spec,2,3,0,rgb,CLEAN), twin=placeVehicle(b,M,m.spec,-2,-3,0,rgb,CLEAN);
  placeVehicle(b,M,m.spec,10,5,0,rgb,CLEAN,{lite:true});
  assert.equal(a.hidePane('glass_side_L'),true);
  assert.equal(a.crackPane(5,[0,1,0]),false);
  assert.equal(a.crackPane('ws',[0.8,1,0]),true);
  assert.equal(a.hidePane(7),false);
  assert.equal(a.setTyreFlat('wheel_FL',0.7),true);
  assert.equal(a.setTyreFlat(4,1),false);
  const group=b.build(), [v,w,lite]=group.userData.vehicles;
  assert.deepEqual(Object.keys(v.sets),['near','shell','shadow']);
  assert.deepEqual(Object.keys(lite.sets),['main','shadow']);
  assert.equal(v.sets.near.trim,w.sets.near.trim);
  assert.equal(v.hidePane,a.hidePane);
  assert.equal(w.setTyreFlat,twin.setTyreFlat);
  for (const {mesh,id} of v.ids) {
    if (!mesh.geometry.attributes.realPart) continue;
    const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
    mesh.material.onBeforeCompile(shader);
    const data=shader.uniforms.realDamage.value.image.data, offset=id*32;
    assert.equal(data[offset+5*4+3],-1);
    assert.equal(data[offset+1*4+3],1);
    assert.ok(Math.abs(data[offset]-m.spec.tyre.r*.18*.7)<1e-6);
    const mirror=w.ids.find(q=>q.mesh===mesh && q.slot===v.ids.find(q=>q.mesh===mesh && q.id===id).slot);
    assert.equal(data[mirror.id*32+5*4+3],0);
    v.setTyreFlat('RR',1);
    if (mesh.geometry.attributes.realRestY) assert.ok(data[offset+3]>0);
    const range=mesh.getGeometryRangeAt(mesh.getGeometryIdAt(id)), ids=mesh.geometry.attributes.realPart.array;
    assert.ok(ids.subarray(range.vertexStart,range.vertexStart+range.vertexCount).some(x=>x>0));
  }
  assert.equal(group.children.find(o=>o.material===vehicleMaterials(M).paint).isBatchedMesh,true);
});

test('box truck wrapper preserves axis, direction, surface and collider arguments', async () => {
  await preloadRealVehicle('boxtruck',quick);
  for (const axis of ['x','z']) {
    const b=builder();
    boxTruck(b,{},0,0,{axis,dir:-1,seed:4});
    const ex=axis==='x'?3.03:1.22, ez=axis==='x'?1.22:3.03;
    assert.deepEqual(b.bounds,[-ex,0,-ez,ex,2.59,ez,{surface:'metal'}]);
    const v=b.build().userData.vehicles[0];
    assert.equal(typeof v.hidePane,'function');
    assert.equal(v.spec,null,'preserve the procedural truck’s gameplay registration');
    assert.equal(v.realSpec.kind,'boxtruck');
  }
});

test('raw parts mirror the static variant, preserve linear colours, and leave cached masters intact', async () => {
  const m=await preloadRealVehicle('sedan',quick), vr={...CLEAN,flat:0,broken:['ws'],crazed:['rs']};
  for (const lod of ['near','mid','far']) {
    const level=m.levels[lod==='near'?'near':'far'];
    const P=vehicleParts(m.spec,rgb,vr,lod), glass=P.glass[0], trim=P.trim[0];
    assert.ok(glass.index.count<level.window.g.index.count);
    assert.ok(Array.from(glass.index.array).every(i=>level.window.ids[i]!==1));
    assert.ok(level.window.ids.every((id,i)=>id!==2 || glass.attributes.aux.getX(i)===1));
    const i=level.trim.ids.findIndex((id,i)=>id===1 && level.trim.geo.attributes.position.getY(i)>.2);
    assert.ok(trim.attributes.position.getY(i)<level.trim.geo.attributes.position.getY(i));
    assert.equal(trim.attributes.color.getX(i),level.trim.geo.attributes.color.getX(i));
  }
});

test('an unselected procedural type can share all batches with an enabled real model', async () => {
  const {placeVehicle:kit}=await import('../src/vehicle_car.js');
  const {CAR_TYPES}=await import('../src/vehicle_types.js');
  const b=builder(), M={};
  kit(b,M,CAR_TYPES.hatch,-3,0,0,rgb,CLEAN);
  placeVehicle(b,M,CAR_TYPES.sedan,3,0,0,rgb,CLEAN);
  const [original,real]=b.build().userData.vehicles;
  assert.equal(original.hidePane,undefined);
  assert.equal(typeof real.hidePane,'function');
  assert.equal(real.spec,CAR_TYPES.sedan,'network part list comes from the same game spec');
  for (const {mesh,id} of original.ids) {
    const attr=mesh.geometry.attributes.realPart;
    if (!attr) continue;
    const range=mesh.getGeometryRangeAt(mesh.getGeometryIdAt(id));
    assert.ok(attr.array.subarray(range.vertexStart,range.vertexStart+range.vertexCount).every(x=>x===0));
  }
});
