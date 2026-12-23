import test from 'node:test';
import assert from 'node:assert/strict';
import { RecoilState } from '../src/recoil.js';
import { WEAPONS } from '../src/config.js';
function primed(){
  const r=new RecoilState();
  r.kick(WEAPONS.sniper.recoil,1,()=>.5,{});
  r.update(.14,{});
  return r;
}
test('handoff preserves residual motion and restores both axes without starting the next pattern',()=>{
  for(const dt of [.01,.04,.31]){
    const r=primed(), p=r.owedPitch, y=r.owedYaw;
    r.handoff(); assert.equal(r.index,0);
    let pitch=0, yaw=0;
    for(let i=0;i<Math.ceil(.31/dt);i++){
      const a=r.update(dt,{});
      assert.ok(a.pitch>=-1e-12); pitch+=a.pitch; yaw+=a.yaw;
    }
    assert.ok(Math.abs(p-pitch)<1e-9 && Math.abs(y-yaw)<1e-9);
    assert.deepEqual(r.update(dt,{}),{pitch:0,yaw:0});
  }
});
test('a new kick cannot pause the outgoing camera recovery and reset clears both',()=>{
  const r=primed(); r.handoff(); r.update(.08,{}); r.handoff();
  r.kick(WEAPONS.ar.recoil,1,()=>.5,{});
  assert.ok(r.update(.01,{}).pitch>0); assert.equal(r.index,1);
  r.reset(); assert.deepEqual(r.update(.2,{}),{pitch:0,yaw:0});
});
