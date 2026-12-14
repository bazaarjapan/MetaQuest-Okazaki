import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import sharp from 'sharp';
import {decodeDemPng} from '../worker/dem-png.mjs';
import {createSurfaceIndex,validatePlacement,placementFootprint} from '../src/placement.js';
import {createRegionalPlacementEnvironment} from '../src/placement-region.js';
import {REGION_SOURCE_HASHES,REGION_PLACEMENT_BOUNDS,applyDemHeight,createRegionPlacementLoader} from '../worker/regional-placement.mjs';
import {loadCorePlacement} from '../worker/placement-source.mjs';
const source=new Float32Array([0,0,0,1,0,0,0,0,1]);
const candidate={positions:source,position:[1000,999,1000],rotation:[0,0,0],scale:[1,1,1]};
const plane=(x,z,w=2,y=15)=>new Float32Array([x,y,z,x,y,z+w,x+w,y,z,x+w,y,z,x,y,z+w,x+w,y,z+w]);

test('pinned regional manifests and global placement bounds match distributed source bytes',async()=>{
  for(const [file,hash] of Object.entries(REGION_SOURCE_HASHES)){
    const bytes=await readFile(new URL(`../public/region/${file}`,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
    const manifest=JSON.parse(bytes);if(file==='buildings.json')assert.deepEqual(manifest.bounds,REGION_PLACEMENT_BOUNDS);
    for(const tile of manifest.tiles)assert.ok(tile.bytes<2*1024*1024);
  }
});
test('multiple terrain tiles cover a footprint across a seam; holes still fail',()=>{
  const left=createSurfaceIndex(plane(999,999)),right=createSurfaceIndex(plane(1001,999));
  const c={...candidate,scale:[2,1,1]};
  const env={terrain:[left,right],obstacles:[],bounds:[990,990,1010,1010]};
  assert.equal(validatePlacement(c,env).valid,true);assert.equal(validatePlacement(c,env).position[1],15);
  assert.equal(validatePlacement(c,{...env,terrain:[left]}).valid,false);
  const large={...c,scale:[200,1,200]};
  assert.deepEqual(placementFootprint(large),[1000,1000,1200,1200]);
  assert.equal(validatePlacement(large,env).valid,false,'keep the actual map boundary');
  const region={terrain:createSurfaceIndex(plane(999,999,205)),obstacles:[],bounds:[990,990,1210,1210]};
  assert.equal(validatePlacement(large,region).valid,true);
  assert.throws(()=>placementFootprint({...c,scale:[1e308,1,1]}));
});
test('STL preview uses loaded ground through buildings while navigation still requires building data',()=>{
  const core={terrain:createSurfaceIndex(plane(0,0)),obstacles:[createSurfaceIndex(plane(0,0,1,27))],bounds:[0,0,2,2],terrainMeshes:[]};
  const geom=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(plane(999,999),3));
  const mesh=new THREE.Mesh(geom);mesh.userData={regionType:'terrain',regionTileId:'ground'};
  const building=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(plane(1000.2,1000.2,.2,20),3)));
  building.userData={regionType:'building',regionTileId:'buildings'};
  let meshes=[mesh];
  const manifest={bounds:[990,990,1010,1010],tiles:[{id:'ground',type:'terrain',bounds:[999,999,1002,1002]},{id:'buildings',type:'building',bounds:[999,999,1002,1002]}]};
  const env=createRegionalPlacementEnvironment({getCore:()=>core,getManifest:()=>manifest,getMeshes:()=>meshes});
  const place=()=>validatePlacement(candidate,env(candidate,{includeBuildings:false}));
  assert.equal(env.sampleBuildingHeight(.5,.5),27);
  assert.equal(env.sampleBuildingHeight(1000.25,1000.25),null);
  assert.match(validatePlacement(candidate,env(candidate)).error,/still loading/);
  assert.equal(place().position[1],15);
  meshes=[mesh,building];assert.match(validatePlacement(candidate,env(candidate)).error,/overlaps/);
  assert.equal(env.sampleBuildingHeight(1000.25,1000.25),20);
  assert.equal(env.sampleBuildingHeight(1000,1000),null);
  assert.equal(place().position[1],15);
  meshes=[building];assert.equal(place().valid,false);
});
test('PNG DEM decoder matches RGB heights including missing, negative and alpha samples',async()=>{
  const pixels=Buffer.alloc(256*256*4);
  for(let i=0;i<65536;i++){const value=i%3===0?8388608:i%3===1?1234:16777216-1234;pixels[i*4]=value>>16;pixels[i*4+1]=(value>>8)&255;pixels[i*4+2]=value&255;pixels[i*4+3]=255;}
  pixels[7]=0;
  for(const adaptiveFiltering of [false,true]){
    const png=await sharp(pixels,{raw:{width:256,height:256,channels:4}}).png({adaptiveFiltering,palette:false}).toBuffer();
    const parsed=await decodeDemPng(Uint8Array.from(png).buffer);
    assert.ok(Number.isNaN(parsed[0]));assert.ok(Number.isNaN(parsed[1]));assert.equal(parsed[2],-12.34);assert.equal(parsed[4],12.34);
    await assert.rejects(decodeDemPng(Uint8Array.from(png.subarray(0,40)).buffer));
  }
});
test('PNG DEM interpolation shares adjacent border samples and fails closed on missing height',async()=>{
  const tile={zoom:14,x:14435,y:6493,heightMode:'live-gsi-dem',demUrl:'https://cyberjapandata.gsi.go.jp/xyz/dem_png/14/14435/6493.png'};
  const mesh={positions:new Float32Array(9),uv:new Float32Array([1,0,0,1,.5,.5])};
  const getDem=async(x,y)=>new Float64Array(65536).fill(x-14435+(y-6493)*10+25);
  await applyDemHeight(mesh,tile,getDem);assert.deepEqual([mesh.positions[1],mesh.positions[4],mesh.positions[7]],[36,25,25]);
  await assert.rejects(applyDemHeight(mesh,tile,async()=>new Float64Array(65536).fill(NaN)),/unavailable/);
});
test('authoritative loader snaps inside an actual building and refuses missing verified terrain',async()=>{
  const requested=[];
  const binding={async fetch(request){
    const url=new URL(request.url);requested.push(url.pathname);
    try{return new Response(await readFile(new URL(`../public${url.pathname}`,import.meta.url)));}catch{return new Response('',{status:404});}
  }};
  const png=await sharp({create:{width:256,height:256,channels:3,background:{r:0,g:9,b:196}}}).png().toBuffer();let calls=0;
  const loader=createRegionPlacementLoader(binding,{fetchImpl:async(url,options)=>{calls++;assert.equal(options.redirect,'manual');assert.match(url,/^https:\/\/cyberjapandata.gsi.go.jp\/xyz\/dem_png\/14\/\d+\/\d+\.png$/);return new Response(png);}});
  const inside={...candidate,position:[229,999,102]};
  assert.match(validatePlacement(inside,await loadCorePlacement(binding)).error,/overlaps/);
  requested.length=0;
  const inBuilding=validatePlacement(inside,await loader(inside));
  assert.ok(inBuilding.valid,inBuilding.error);
  assert.ok(Math.abs(inBuilding.position[1]-16.57)<.15);
  assert.deepEqual(requested,['/city/manifest.json','/city/mesh-4.bin']);
  const env=await loader(candidate);assert.ok(Array.isArray(env.terrain));assert.ok(calls>0);
  assert.ok(!requested.includes('/region/buildings.json'));
  assert.equal(validatePlacement(candidate,env).position[1],25);
  const failLoader=createRegionPlacementLoader(binding,{fetchImpl:async()=>new Response('',{status:503})});
  await assert.rejects(failLoader(candidate),error=>error.code==='placement_source_unavailable');
  await assert.rejects(createRegionPlacementLoader(binding,{fetchImpl:async()=>new Response('',{status:302,headers:{Location:'https://example.org'}})})(candidate),error=>error.code==='placement_source_unavailable');
  const badBinding={fetch:async req=>new URL(req.url).pathname.startsWith('/region/')?new Response('corrupt'):binding.fetch(req)};
  await assert.rejects(createRegionPlacementLoader(badBinding)(candidate),error=>error.code==='placement_source_unavailable');
});
