import test from 'node:test';
import assert from 'node:assert/strict';
import { holdSpawn } from '../src/hold_spawn.js';

const at=(x,z=0)=>({x,y:0,z});
function choose(xs, mates=[], los=()=>false, enemies=[at(26)]) {
  const nav={randomNear:()=>({x:xs.shift()??2,h:0,z:0})};
  return holdSpawn([at(0)],at(0),{enemies,mates},los,nav);
}
test('a hidden anchor does not make a visible, too-close or occupied offset safe',()=>{
  assert.deepEqual(choose([.5,2,-2],[],p=>p[0]===.5),[-2,0,0]);
  assert.deepEqual(choose([-2,1],[at(-2)]),[1,0,0]);
  assert.equal(choose([2],[at(0)]),null);
});
test('unsafe offsets fall back only to a checked anchor or the normal spawn picker',()=>{
  assert.deepEqual(choose([2]),[0,0,0]);
  assert.equal(choose([2],[],()=>true),null);
  assert.equal(choose([-2],[],()=>false,[at(24)]),null);
  assert.equal(choose([NaN],[at(0)]),null);
});
test('a second safe owned point is considered before giving up',()=>{
  const pick=holdSpawn([at(40),at(0)],at(1),{enemies:[],mates:[at(0)]},()=>false,null);
  assert.deepEqual(pick,[40,0,0]);
});
