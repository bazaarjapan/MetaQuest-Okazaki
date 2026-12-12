import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Fog, Scene, Texture, Vector3 } from 'three';
import { createCityLight, shadowSize } from '../src/city-light.js';
import { createCitySurfaceMap } from '../src/city-surface-map.js';
import { coverAtlas, coverRegion, coverTransform } from '../src/land-cover.js';

function fixture() {
  const scene = new Scene(), map = {};
  scene.fog = new Fog(0, 0, 1);
  const light = createCityLight(scene, {shadowMap:map});
  const params = {game:true, quality:'balanced', xr:false, evening:false, radius:2400,
    buildingRevision:1, position:new Vector3(190, 74, 111)};
  function draw(time, options = {}) {
    map.needsUpdate = false;
    light.update({...params, time, ...options});
    return map.needsUpdate;
  }
  return {scene, map, light, draw, sun:light.sun};
}

test('daylight follows streamed buildings, coalesces arrivals and holds still while walking', () => {
  const {draw, light, sun, map, scene} = fixture();
  assert.equal(draw(0), true);
  assert.equal(map.autoUpdate, false);
  const direction = () => sun.position.clone().sub(sun.target.position);
  const original = direction();
  const dayFar = scene.fog.far;
  assert.equal(draw(500), false);
  assert.equal(draw(1100, {position:new Vector3(197, 73, 106)}), false);
  light.invalidate();
  assert.equal(draw(1200), true);
  assert.equal(draw(1250, {buildingRevision:2}), false);
  assert.equal(draw(1600, {buildingRevision:2}), true);
  const position = new Vector3(1031, 25, -2877);
  assert.equal(draw(1601, {position, buildingRevision:2}), true);
  assert.ok(sun.target.position.distanceTo(position)<.5);
  assert.ok(original.distanceTo(direction())<1e-9);
  assert.equal(draw(1602, {position, buildingRevision:2, evening:true}), true);
  assert.ok(direction().y < original.y);
  assert.ok(scene.fog.far < dayFar);
  draw(1700, {position:new Vector3(300, 1350, 320)});
  assert.ok(scene.fog.far > 2000);
});

test('one bounded shadow texture, released on VR downsizing and lightweight or photo mode', () => {
  const {draw, sun, map, scene, light} = fixture();
  assert.equal(shadowSize('balanced',true,false), 1024);
  assert.equal(shadowSize('performance',true,true), 0);
  draw(0, {quality:'high'});
  assert.equal(sun.shadow.mapSize.x, 2048);
  let releases = 0;
  const allocation = () => { sun.shadow.map = {dispose(){ releases++; }}; };
  allocation();
  draw(20, {quality:'high', xr:true});
  assert.equal(releases, 1);
  assert.deepEqual(sun.shadow.mapSize.toArray(), [1024,1024]);
  allocation();
  draw(40, {quality:'performance'});
  assert.equal(releases, 2);
  assert.equal(map.enabled, false);
  draw(60, {game:false});
  assert.equal(map.enabled, false);
  draw(80, {game:false,quality:'high'});
  assert.equal(map.enabled, true);
  assert.deepEqual(sun.target.position.toArray(), [0,0,0]);
  assert.deepEqual(sun.position.toArray(), [-280,330,150]);
  assert.equal(scene.fog.far, 2900);
  assert.equal(sun.shadow.camera.left, -480);
  assert.equal(draw(500, {game:false,quality:'high',buildingRevision:2}),false);
  light.invalidate();
  assert.equal(draw(550, {game:false,quality:'high'}),true);
  allocation();
  draw(600, {game:false});
  assert.equal(releases, 3);
});

test('land-cover samples keep north up and match the base UVs for every streamed crop', async () => {
  const load = async path => JSON.parse(await readFile(new URL('../public/'+path, import.meta.url)));
  const {near} = await load('field/manifest.json');
  const {tiles} = await load('region/terrain.json');
  const boxes = tiles.map(coverRegion);
  assert.equal(new Set(boxes.map(box=>box.join(','))).size, 154);
  assert.deepEqual(coverRegion({zoom:14,x:14431,y:6487}), [0,0,64,64]);
  assert.deepEqual(coverRegion({zoom:14,x:14444,y:6497}), [832,640,64,64]);
  assert.equal(coverRegion({zoom:14,x:14445,y:6497}), null);
  const testCrop = (box, rect) => {
    const [x,y,w,h] = box, [u0,v0,u1,v1] = rect ?? [0,0,1,1];
    const [a,b,c,d] = coverTransform(box, rect);
    for(const [s,t] of [[0,0],[1,1],[.67,.42]]) {
      assert.ok(Math.abs(a+s*c-(x+w*(u0+s*(u1-u0))))<.0001);
      assert.ok(Math.abs(b+t*d-(y+h*(1-v0-t*(v1-v0))))<.0001);
    }
  };
  for (const item of near.core) testCrop(coverAtlas.core, item.rect);
  for (const tile of tiles) testCrop(coverRegion(tile), near.region[tile.id].rect);
});

test('optional finish ignores stale results and releases its image when the style changes', async () => {
  const pending = [];
  const renderer = {capabilities:{maxTextureSize:2048}, xr:{enabled:false},
    getRenderTarget(){},getViewport(){},getScissor(){},getScissorTest(){},getClearColor(){},getClearAlpha(){},
    setRenderTarget(){},setViewport(){},setScissor(){},setScissorTest(){},setClearColor(){},render(){}};
  const map = createCitySurfaceMap(renderer, {loadCover:()=>new Promise(resolve=>pending.push(resolve))});
  const draw = (enabled, quality='balanced') => map.update({position:new Vector3(),enabled,quality});
  let disposed = 0;
  async function complete() {
    const texture = new Texture();
    texture.addEventListener('dispose',()=>disposed++);
    pending.shift()(texture);
    await Promise.resolve();
  }
  draw(true,'performance');
  assert.equal(pending.length,0);
  draw(true);draw(true);draw(true);
  assert.equal(pending.length,1);
  draw(false);
  await complete();
  assert.equal(disposed,1);
  assert.equal(map.getState().coverReady,false);
  draw(true); draw(false); draw(true);
  assert.equal(pending.length,1);
  await complete();
  assert.equal(map.getState().coverBytes,896*1216*4);
  draw(true,'performance');
  assert.equal(disposed,2);
  draw(true);
  map.dispose();
  await complete();
  assert.equal(disposed,3);
});
