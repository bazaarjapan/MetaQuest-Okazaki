import test from 'node:test';
import assert from 'node:assert/strict';
import {findWorkLanding,findGatherLanding} from '../src/workshop-landing.js';
import {createSurfaceIndex} from '../src/placement.js';
const box={min:{x:-2,y:0,z:-2},max:{x:2,y:5,z:2}};
const viewer={x:20,z:0};
const ground=createSurfaceIndex(new Float32Array([-50,7,-50,50,7,-50,50,7,50,-50,7,-50,50,7,50,-50,7,50]));
const env=()=>({terrain:ground,obstacles:[],bounds:[-50,-50,50,50]});
const work={min:[-2,7,-2],max:[2,12,2]};
test('thirty pupils get distinct viewpoints around the work including when some need an alternate ring',()=>{
  const blocked={min:[-6,7,7],max:[6,12,13]};
  const places=Array.from({length:30},(_,i)=>findGatherLanding(work,i,30,env,[work,blocked],()=>7));
  for(const [i,{feet:[x,y,z],center}] of places.entries()){
    assert.deepEqual(center,[0,9.5,0]);assert.ok(Math.abs(y-7)<1e-8);
    assert.ok(Math.abs(x)>6.5 || z<6.5 || z>13.5);
    for(const {feet} of places.slice(0,i))assert.ok(Math.hypot(x-feet[0],z-feet[2])>1.99);
  }
});
test('gather never guesses missing terrain, lands in a building, or accepts an invalid assignment',()=>{
  assert.equal(findGatherLanding(work,0,1,env,[work],()=>null),null);
  assert.equal(findGatherLanding(work,0,1,env,[work],x=>7+x*2),null);
  assert.equal(findGatherLanding(work,0,1,()=>({...env(),error:'loading'}),[work]),null);
  assert.equal(findGatherLanding(work,0,1,()=>({...env(),obstacles:[ground]}),[work]),null);
  for(const [slot,count] of [[0,0],[-1,1],[1,1],[0,31],[0.5,2]])assert.equal(findGatherLanding(work,slot,count,env,[work]),null);
});
test('landing uses real ground beside object, nearest side first',()=>{
  assert.deepEqual(findWorkLanding(box,viewer,env,[box]),[4,7,0]);
});
test('landing avoids occupied works and building surfaces',()=>{
  const occupied={min:{x:3,z:-2},max:{x:5,z:2}};
  const landing=findWorkLanding(box,viewer,env,[box,occupied]);
  assert.notDeepEqual(landing,[4,7,0]);
  assert.equal(findWorkLanding(box,viewer,()=>({...env(),obstacles:[ground]})),null);
});
test('missing terrain, incomplete streaming and holes never create a fabricated floor',()=>{
  assert.equal(findWorkLanding(box,viewer,()=>({...env(),error:'Nearby placement terrain or buildings are still loading'})),null);
  assert.equal(findWorkLanding(box,viewer,()=>({bounds:[-50,-50,50,50]})),null);
});
