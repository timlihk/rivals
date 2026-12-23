import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioWorld} from '../src/audio_world.js';
test('around a corner gain and cutoff settle smoothly in both directions without extra rays',()=>{
  const w=new AudioWorld();
  let open=true;
  const physics={los:()=>open};
  function at(time,x=0,mapKey='pier'){
    w.sync({physics,time,mapKey});
    w.rays=0;
    const p=w.place(x,1,-10,1,{});
    assert.ok(w.rays<=2); return p;
  }
  const clear=at(0); open=false;
  const edge=at(.03,.1), deeper=at(.1,.2), wall=at(.9,.2);
  for(const k of ['gain','cutoff']) assert.ok(clear[k]>edge[k] && edge[k]>deeper[k] && deeper[k]>wall[k]);
  open=true; const back=at(.93);
  assert.ok(back.gain>wall.gain && back.gain<clear.gain);
  assert.equal(at(.95,10).occl,0);
  assert.equal(at(.96,0,'town').occl,0);
});
test('skipped rays and a distant emitter never borrow muffling',()=>{
  const w=new AudioWorld(), physics={los:()=>false};
  w.sync({time:1,physics}); assert.equal(w.place(0,1,-10,1,{}).occl,1);
  assert.equal(w.place(0,1,-10,1,{},false).occl,0);
  physics.los=()=>true;
  assert.equal(w.place(10,1,-10,1,{}).occl,0);
});
