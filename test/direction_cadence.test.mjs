import test from 'node:test';
import assert from 'node:assert/strict';
import { directionScale, gaitMove, createGait, strideFor } from '../src/step_cadence.js';
test('stride follows facing and blends continuously across diagonals, rest and mirrored strafes',()=>{
  assert.equal(directionScale(0,-5,0),1);
  assert.equal(directionScale(0,0,0),1);
  assert.equal(directionScale(-5,0,0),directionScale(5,0,0));
  assert.equal(directionScale(-5,0,Math.PI/2),1);
  assert.ok(directionScale(0,5,0)<directionScale(5,0,0));
  assert.ok(directionScale(5,0,0)<directionScale(5,-5,0) && directionScale(5,-5,0)<1);
});
test('equal travel produces more steps backwards than sideways and forwards, independent of frame rate',()=>{
  const counts=(hz)=>[[0,4],[4,0],[0,-4]].map(([x,z])=>{
    const g=createGait(), stride=strideFor(4)*directionScale(x,z,0);
    for(let i=0;i<hz*30;i++) gaitMove(g,4/hz,4,stride);
    return g.count;
  });
  const [b,s,f]=counts(60); assert.ok(b>s && s>f); assert.deepEqual(counts(30),counts(120));
});
