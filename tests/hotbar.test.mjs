import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import * as THREE from "three";
import { createHotbarSlots } from "../src/hotbar-slots.js";
import { stlTarget } from "../src/stl-target.js";
const source=(await readFile(new URL("../src/hotbar.js",import.meta.url),"utf8")).replace(/^import .*;\r?\n/gm,"").replace(/^export /gm,"");
const api=vm.runInNewContext(source+"\n({hotbarSlot,placementScaleFactor})");
test("number row 1 through 0 maps exactly to ten distinct slots",()=>{
  assert.deepEqual([1,2,3,4,5,6,7,8,9,0].map(n=>api.hotbarSlot(`Digit${n}`)),[0,1,2,3,4,5,6,7,8,9]);
  for(const key of ["KeyW","Escape","Digit10","Numpad1","F5",""]) assert.equal(api.hotbarSlot(key),-1);
});
test("wheel normalizes devices, scales proportionally, and has no upper scale cap",()=>{
  const factor=(deltaY,deltaMode=0,scale=[1,1,1])=>api.placementScaleFactor({deltaY,deltaMode},scale);
  assert.ok(Math.abs(factor(-100)-1.1)<1e-12);
  assert.ok(Math.abs(factor(100)*factor(-100)-1)<1e-12);
  assert.equal(factor(-100),factor(-6.25,1));assert.equal(factor(-100),factor(-.125,2));
  assert.equal(factor(-100,0,[100,50,25]),factor(-100));assert.equal(factor(100,0,[1e-6,2e-6,4e-6]),1);
  assert.equal(factor(100,0,[1000,1000,1000]),factor(100));assert.equal(factor(-100,0,[1000,1000,1000]),factor(-100));
  assert.equal(factor(-100,0,[1e-7,1e-7,1e-7]),10);assert.equal(factor(100,0,[1e-7,1e-7,1e-7]),1);
  assert.ok(factor(1e9)>.7);
  for(const event of [{deltaY:NaN},{deltaY:Infinity},{deltaY:100,ctrlKey:true},{deltaY:100,metaKey:true},{deltaY:100,deltaMode:3}])
    assert.equal(api.placementScaleFactor(event,[1,1,1]),1);
});

function harness() {
  class Node {
    constructor() { this.children=[]; this.events={}; this.dataset={}; this.classList={toggle(){}}; }
    showModal(){this.open=true;}
    close(){this.open=false;}
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children=nodes; }
    setAttribute() {}
    addEventListener(type,fn) { this.events[type]=fn; }
    getBoundingClientRect() { return {left:0,top:0,width:800,height:600}; }
  }
  const canvas=new Node(); canvas.parentElement=new Node();
  const document=Object.assign(new Node(),{createElement:()=>new Node(),querySelector:()=>null,pointerLockElement:null});
  canvas.focus=()=>{document.activeElement=canvas;};
  const window=new Node();
  let aimedAvatar = null;
  const punches = [];
  let xr=false, xrPending=false, picking=false, calls=0, now=0, removals=0, commits=0, current=null, canEdit=true, ground=[], obstacles=[], menuOpen=false, looking=false, adjustments=0, moves=0, activations=0, busy=false;
  const object={id:"object",assetId:"asset",editable:true,committed:true};
  const workshop={group:{children:[{userData:{creationId:"object"}}]},
    getState(){calls++;return {userId:"student",worldId:"world",canEdit,picking,busy,ownAssets:[{id:"new-asset",name:"test.stl"}],objects:[object],current};},
    getHeldDraft(){return current && !current.committed ? {} : null;},
    async useAsset(){current={id:"draft",assetId:"new-asset",committed:false,editable:true,scale:[1,1,1]};return true;},
    adjustSelected({scaleFactor,position}){adjustments++;current.scale=current.scale.map(v=>v*scaleFactor);if(position)current.position=position;return {valid:true};},
    targetOnRay(ray) {
      const meshes = [...ground, ...obstacles, ...workshop.group.children.filter(mesh => !mesh.userData.isDraft)];
      return ray.intersectObjects(meshes)[0] ?? { object: null, point: ray.ray.at(5, new THREE.Vector3()) };
    },
    moveSelected(position){moves++; current.position=position; return {valid:true};},
    async commitSelected(){commits++;return true;},
    selectObject(){return true;},cancelDraft(){current=null;return true;},async retrieveSelected(){removals++;return true;}};
  class Raycaster extends THREE.Raycaster {
    intersectObjects(objects) {
      return objects.map(object => ({ object, distance: object.distance ?? 1, point: new THREE.Vector3() }))
        .filter(hit => hit.distance >= this.near && hit.distance <= this.far)
        .sort((a, b) => a.distance - b.distance);
    }
  }
  const context=vm.createContext({THREE:{...THREE,Raycaster},createHotbarSlots,document,window,setTimeout,clearTimeout,performance:{now:()=>now}});
  const factory=vm.runInContext(source+"\ncreateHotbar",context);
  const hotbar=factory({workshop,getUser(){return null;},camera:new THREE.PerspectiveCamera(),canvas,
    scene:new THREE.Scene(),getEnvironment:()=>({terrainMeshes:ground}),getObstacles:()=>obstacles,isXR:()=>xr,isXRPending:()=>xrPending,isLooking:()=>looking,menu:{getState:()=>({open:menuOpen})},onActivate:()=>activations++,
    pickAvatar: () => aimedAvatar, onPunch: id => punches.push(id)});
  return {hotbar,canvas,window,workshop,document,punches,setAvatar:value=>{aimedAvatar=value;},setGround:value=>{ground=value;},setObstacles:value=>{obstacles=value;},setEditable:value=>{canEdit=value;},
    async selectDraft(){hotbar.update(0);canvas.parentElement.children[0].children[1].onclick();await new Promise(setImmediate);},
    setMenu:value=>{menuOpen=value;},setPicking:value=>{picking=value;},setXRPending:value=>{xrPending=value;},setLooking:value=>{looking=value;},get adjustments(){return adjustments;},get moves(){return moves;},get commits(){return commits;},
    setBusy:value=>{busy=value;},get activations(){return activations;},
    setXR:value=>{xr=value;},setTime:value=>{now=value;},get calls(){return calls;},get removals(){return removals;}};
}
test("numbered slots survive library order changes, skip occupied slots and stay scoped to the owner and room", () => {
  const prefs = new Map();
  const storage = {getItem: key => prefs.get(key), setItem: (key, value) => prefs.set(key, value)};
  const state = {userId:"student", worldId:"room", canEdit:true, ownAssets:[]};
  const layout = createHotbarSlots(storage);
  const ids = boxes => boxes.map(asset => asset?.id ?? "-").join("");
  for (const [id, start] of [["a",1],["b",3],["c",1],["d",9],["e",9]]) {
    state.ownAssets.push({id, name:"same.stl"});
    layout.assign(state,id,start);
  }
  assert.equal(ids(layout.read(state)), "eacb-----d");
  assert.equal(ids(createHotbarSlots(storage).read({...state,ownAssets:[...state.ownAssets].reverse()})), "eacb-----d");
  assert.equal(ids(layout.read({...state, userId:"other"})), "abcde-----");
  assert.equal(ids(layout.read({...state, worldId:"other"})), "abcde-----");
  assert.equal(ids(layout.read({...state, canEdit:false})), "----------");
  assert.equal(ids(layout.read(state)), "eacb-----d");
});

test("missing, corrupt or disabled browser storage cannot hide a cloud STL", () => {
  const state = {userId:"student", worldId:"room", canEdit:true, ownAssets:[{id:"a"},{id:"b"}]};
  const blocked = () => { throw Error("storage disabled"); };
  for (const getItem of [blocked, () => "bad", () => '["a","a","old",null,null,null,null,null,null,null]']) {
    const layout = createHotbarSlots({getItem,setItem:blocked});
    assert.deepEqual(layout.read(state).filter(Boolean), state.ownAssets);
    layout.assign(state, "b", 8);
    assert.equal(layout.read(state)[8].id,"b");
  }
});

test("picker targets slot 2, preserves a held item on cancel and shows a failed retry above the preview", async () => {
  const h = harness(), [root,hint] = h.canvas.parentElement.children;
  const [file,first,second,third] = root.children;
  let current = null;
  const ownAssets = [];
  const pick = () => { file.files = [{name:"a.stl"}]; return file.onchange(); };
  file.click = () => {};
  h.workshop.getState = () => ({userId:"student", worldId:"world", canEdit:true, current,
    ownAssets, objects:[], message:"STLの形式が不正です"});
  h.workshop.getHeldDraft = () => current;
  h.workshop.importFiles = async (_, {onSaved}) => {
    ownAssets.push({id:"a",name:"a.stl"}); onSaved("a");
    current={id:"item",assetId:"a",committed:false};return true;
  };
  h.hotbar.update(0);
  h.window.events.keydown({code:"Digit2",preventDefault(){}});
  await pick();
  assert.equal(h.hotbar.getState().active, 1);
  assert.equal(first.children[1].textContent, "+ STL");
  assert.equal(second.children[1].textContent, "a");
  third.onclick(); file.oncancel();
  assert.equal(h.hotbar.getState().active, 1);
  h.workshop.importFiles = async () => false;
  third.onclick();await pick();h.hotbar.update(200);
  assert.match(hint.textContent,/3番.*形式/);
  assert.equal(h.hotbar.getState().active, 1);
  assert.equal(file.value, "");
  assert.equal(third.children[1].textContent, "+ STL");
  h.setTime(13000);h.hotbar.update(13000);
  assert.doesNotMatch(hint.textContent,/3番/);
});

test("switching users with the file chooser open cannot upload to the new account", async () => {
  const h=harness(), [root]=h.canvas.parentElement.children, [file,,second]=root.children;
  const state=h.workshop.getState();
  h.workshop.getState=()=>state;
  file.click=()=>{}; h.hotbar.update(0); second.onclick();
  state.userId="other"; h.hotbar.update(100);
  file.files=[{name:"mine.stl"}]; await file.onchange();
  assert.equal(file.value,""); assert.equal(h.hotbar.getState().active,-1);
});

test("selecting a saved STL restores canvas focus; same slot and Q put it away without deleting assets",async()=>{
  const h=harness();
  h.document.activeElement={matches:()=>true};
  await h.selectDraft();
  assert.equal(h.document.activeElement,h.canvas);assert.equal(h.activations,1);
  assert.equal(h.hotbar.getState().aiming,true);
  await h.selectDraft();h.hotbar.update(200);
  assert.equal(h.workshop.getState().current,null);assert.equal(h.hotbar.getState().aiming,false);
  assert.equal(h.hotbar.getState().active,-1);
  await h.selectDraft();
  h.window.events.keydown({code:"KeyQ",preventDefault(){}});
  h.hotbar.update(400);
  assert.equal(h.workshop.getState().current,null);assert.equal(h.hotbar.getState().aiming,false);
  assert.equal(h.workshop.getState().ownAssets.length,1);assert.equal(h.removals,0);assert.equal(h.commits,0);
});

test("resting tips match inventory and do not advertise unavailable placement controls", () => {
  const h=harness(), hint=h.canvas.parentElement.children[1];
  const state={userId:"learner",worldId:"world",canEdit:true,ownAssets:[],objects:[],current:null};
  h.workshop.getState=()=>state;
  h.hotbar.update(0);
  assert.match(hint.textContent,/最初のSTL作品/);
  state.ownAssets=[{id:"a",name:"駅.stl"}];h.hotbar.update(1);
  assert.match(hint.textContent,/手に持つ/);assert.doesNotMatch(hint.textContent,/右クリック/);
  state.objects=[{id:"one",assetId:"a",committed:true,editable:true}];h.hotbar.update(2);
  assert.match(hint.textContent,/配置済みの枠/);
  state.canEdit=false;h.hotbar.update(3);assert.equal(hint.textContent,"");
});
test("slot icons load once across frames and a late previous owner's icon cannot replace them", async () => {
  const h = harness(), requests = [];
  const state = { userId: "one", worldId: "class", canEdit: true, ownAssets: [{ id: "one-file", name: "塔.stl" }], objects: [] };
  h.workshop.getState = () => state;
  h.workshop.getAssetThumbnail = id => new Promise(resolve => requests.push({ id, resolve }));
  const slot = h.canvas.parentElement.children[0].children[1];
  h.hotbar.update(0);
  h.hotbar.update(16);
  state.userId = "two"; state.ownAssets = [{ id: "two-file", name: "橋.stl" }];
  h.hotbar.update(32);
  assert.deepEqual(requests.map(request => request.id), ["one-file", "two-file"]);
  requests[1].resolve("data:new");
  requests[0].resolve("data:old");
  await new Promise(setImmediate);
  assert.equal(slot.children.length, 4);
  assert.equal(slot.children[1].textContent, "橋");
  assert.equal(slot.children[3].src, "data:new");
  assert.equal(slot.children[3].alt, "");
});
test("stash button clears the hand, while saving, typing, modals and XR transitions protect it",async()=>{
  const h=harness();await h.selectDraft();
  for(const setup of [
    value=>h.setBusy(value),value=>h.setMenu(value),value=>h.setXRPending(value),
    value=>h.setXR(value),value=>h.setEditable(!value),value=>{h.document.hidden=value;},
    value=>{h.document.activeElement=value?{isContentEditable:true}:h.canvas;}
  ]) {
    setup(true);h.window.events.keydown({code:"KeyQ",preventDefault(){}});setup(false);
    assert.ok(h.workshop.getHeldDraft());
  }
  const button=h.canvas.parentElement.children.at(-1).children[1];
  h.document.activeElement=button;button.onclick();h.hotbar.update(200);
  assert.equal(h.document.activeElement,h.canvas);assert.equal(h.workshop.getHeldDraft(),null);
});
test("a delayed selection never resumes input after the user leaves the window",async()=>{
  const h=harness();let finish;
  h.workshop.useAsset=()=>new Promise(resolve=>{finish=resolve;});
  await h.selectDraft();assert.equal(h.activations,1);
  h.window.events.blur();h.document.hidden=true;
  finish(true);await new Promise(setImmediate);
  assert.equal(h.activations,1);
});
test("app hotbar activation preserves ongoing movement and never resumes mobile or XR input",async()=>{
  const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
  const callback=main.match(/onActivate: \(\) => \{([\s\S]*?)\r?\n  \},\r?\n  isLooking:/)?.[1];
  const activation=main.match(/function activateCreativeInput\(\) \{[\s\S]*?^\}/m)[0];
  assert.ok(callback,"actual app activation callback");
  let resumes=0,steps=0,mobile=false,suspendedXR=false;
  const context={activityAllowed:true,state:{ready:true,free:true,xr:false},questBrowser:false,xrEntering:false,followingAccountPose:true,
    adaptiveUi:{getState:()=>({mobile,open:false})},creative:{getState:()=>({mode:"creative",suspendedXR}),step:(_,options)=>{assert.equal(options.following,true);steps++;}},
    document:{hidden:false,querySelector:()=>null},workshop:{isPicking:()=>false},setFree:()=>resumes++};
  const activate=vm.runInNewContext(activation + `()=>{${callback}}`,context);
  activate();assert.equal(resumes,0);assert.equal(steps,1);
  context.state.free=false;activate();assert.equal(resumes,1);assert.equal(steps,2);
  mobile=true;activate();mobile=false;suspendedXR=true;activate();
  suspendedXR=false;context.document.hidden=true;activate();
  assert.equal(resumes,1);assert.equal(steps,2);
});
test("hidden VR hotbar performs no school or workshop snapshot allocations",()=>{
  const h=harness(); h.setXR(true);
  for(let frame=0;frame<100;frame++) h.hotbar.update(frame*16);
  assert.equal(h.calls,0); assert.equal(h.hotbar.getState().aiming,false);
});

test('placed slot click opens actions without moving; actions recheck identity and ownership',async()=>{
  const h=harness();let details=0,locates=0;
  const state={userId:'a',worldId:'world',canEdit:true,ownAssets:[{id:'asset',name:'mine.stl'}],objects:[{id:'mine',assetId:'asset',editable:true,committed:true}]};
  h.workshop.getState=()=>state;h.workshop.open=options=>{assert.equal(options.editSelected,true);details++;};h.workshop.locateSelected=async()=>locates++;
  h.hotbar.update(0);
  const slot=h.canvas.parentElement.children[0].children[1],dialog=h.canvas.parentElement.children[5];
  slot.onclick();assert.equal(details,0);assert.equal(locates,0);assert.equal(dialog.open,true);assert.equal(h.activations,0);
  slot.events.contextmenu({preventDefault(){}});assert.equal(dialog.open,true);
  await dialog.children[1].onclick();assert.equal(locates,1);assert.equal(dialog.open,false);
  slot.onclick();await dialog.children[3].onclick();assert.equal(details,1);assert.equal(dialog.open,false);
  slot.events.contextmenu({preventDefault(){}});state.userId='b';
  await dialog.children[2].onclick();assert.equal(h.removals,0);
  state.objects[0].editable=false;slot.events.contextmenu({preventDefault(){}});assert.equal(dialog.open,false);
  state.objects[0].editable=true;slot.events.contextmenu({preventDefault(){}});
  dialog.events.cancel();assert.equal(dialog.open,false);
  state.objects[0].title='新しい展示名';h.hotbar.update(200);
  assert.equal(slot.children[1].textContent,'新しい展示名');assert.match(slot.title,/クリック/);
});

test('touch long press opens actions, suppresses click, and movement cancels it',async()=>{
  const h=harness();h.workshop.getState=()=>({userId:'a',worldId:'w',canEdit:true,ownAssets:[{id:'asset',name:'mine.stl'}],objects:[{id:'mine',assetId:'asset',editable:true,committed:true}]});
  let selects=0;h.workshop.selectObject=()=>{selects++;return true;};h.hotbar.update(0);
  const slot=h.canvas.parentElement.children[0].children[1],dialog=h.canvas.parentElement.children[5];
  const down={pointerType:'touch',pointerId:1,clientX:10,clientY:10};
  slot.events.pointerdown(down);slot.events.pointermove({...down,clientX:25});
  await new Promise(r=>setTimeout(r,570));assert.ok(!dialog.open);
  slot.events.pointerdown(down);await new Promise(r=>setTimeout(r,570));assert.equal(dialog.open,true);
  slot.events.pointerup();slot.onclick();assert.equal(selects,0);
  h.setXR(true);h.hotbar.update(600);assert.equal(dialog.open,false);
});

test('a held draft imported outside the hotbar becomes placeable, including after VR',async()=>{
  const h=harness();h.hotbar.update(0);
  await h.workshop.useAsset();h.workshop.getHeldDraft=()=>({});
  h.hotbar.update(200);assert.equal(h.hotbar.pointerContext().mode,'place');
  h.setXR(true);h.hotbar.update(400);assert.equal(h.hotbar.getState().aiming,false);
  h.setXR(false);h.hotbar.update(600);assert.equal(h.hotbar.pointerContext().mode,'place');
  h.setEditable(false);h.hotbar.update(800);assert.equal(h.hotbar.pointerContext(),null);
});
test("right click never retrieves; R requires an owned visible target and rejects repeated keys",async()=>{
  const h=harness();h.hotbar.update(0);
  h.canvas.events.pointerdown({button:2,pointerType:"mouse",clientX:400,clientY:300,preventDefault(){}});
  h.setTime(1000);h.hotbar.update(1000);assert.equal(h.removals,0);
  h.canvas.events.pointermove({clientX:400,clientY:300});
  h.window.events.keydown({code:"KeyR",repeat:true});assert.equal(h.removals,0);
  h.window.events.keydown({code:"KeyR",preventDefault(){}});await new Promise(setImmediate);assert.equal(h.removals,1);
});
test("R cannot retrieve through a wall, after pointer loss, or without ownership",()=>{
  for(const event of ["pointerleave","pointercancel"]) {
    const h=harness(); h.hotbar.update(0);
    h.canvas.events.pointermove({clientX:400,clientY:300});
    h.canvas.events[event](); h.setTime(1000); h.hotbar.update(1000);
    h.window.events.keydown({code:"KeyR",preventDefault(){}});assert.equal(h.removals,0);
  }
  const h=harness();h.hotbar.update(0);h.canvas.events.pointermove({clientX:400,clientY:300});
  h.setObstacles([{distance:.1}]);h.window.events.keydown({code:"KeyR",preventDefault(){}});assert.equal(h.removals,0);
  h.setObstacles([]);h.workshop.getState().objects[0].editable=false;
  h.window.events.keydown({code:"KeyR",preventDefault(){}});assert.equal(h.removals,0);
});

const leftDown=h=>h.canvas.events.pointerdown({button:0,buttons:1,pointerId:7,pointerType:'mouse',clientX:400,clientY:300});
test('left hold retrieves once after 800 ms and never places a draft',async()=>{
  const h=harness();await h.selectDraft();leftDown(h);
  h.setTime(799);h.hotbar.update(799);assert.equal(h.removals,0);assert.equal(h.commits,0);
  h.setTime(880);h.hotbar.update(880);await new Promise(setImmediate);assert.equal(h.removals,1);
  h.setTime(1800);h.hotbar.update(1800);assert.equal(h.removals,1);assert.equal(h.commits,0);
});
test('left hold cancels on release, drag, lost buttons, target change, blocked UI, auth loss and interruption',()=>{
  for(const cancel of [h=>h.window.events.pointerup({pointerId:7,button:0}),
    h=>h.canvas.events.pointermove({pointerId:7,buttons:1,clientX:410,clientY:300}),
    h=>h.canvas.events.pointermove({pointerId:7,buttons:0,clientX:400,clientY:300}),
    h=>h.canvas.events.pointercancel(),h=>h.canvas.events.lostpointercapture(),h=>h.canvas.events.pointerleave(),
    h=>h.window.events.blur(),h=>{h.document.hidden=true;h.document.events.visibilitychange();},
    h=>h.setMenu(true),h=>h.setXR(true),h=>h.setXRPending(true),h=>h.setPicking(true),h=>h.setEditable(false),
    h=>h.setObstacles([{distance:.1}]),h=>{h.workshop.getState().objects[0].editable=false;},
    h=>{h.workshop.getState().objects[0].id='different';}]) {
    const h=harness();h.hotbar.update(0);leftDown(h);cancel(h);h.setTime(1000);h.hotbar.update(1000);
    assert.equal(h.removals,0);assert.equal(h.commits,0);
  }
});
test('left hold cannot begin on another owner or behind an obstacle',()=>{
  for(const setup of [h=>{h.workshop.getState().objects[0].editable=false;},h=>h.setObstacles([{distance:.1}])]) {
    const h=harness();h.hotbar.update(0);setup(h);leftDown(h);h.setTime(1000);h.hotbar.update(1000);assert.equal(h.removals,0);
  }
});

test("wheel affects only an editable held draft; UI, XR, committed and camera gestures are safe",async()=>{
  const h=harness();await h.selectDraft();h.workshop.group.children=[];h.setGround([{}]);
  let prevented=0,stopped=0;const wheel={deltaY:-100,deltaMode:0,clientX:400,clientY:300,preventDefault(){prevented++;},stopImmediatePropagation(){stopped++;}};
  h.canvas.events.wheel(wheel);assert.equal(h.adjustments,0);h.hotbar.update(16);assert.equal(h.adjustments,1);assert.equal(prevented,1);assert.equal(stopped,1);
  assert.ok(Math.abs(h.workshop.getState().current.scale[0]-1.1)<1e-12);
  for(const set of [v=>h.setMenu(v),v=>h.setXR(v),v=>h.setXRPending(v),v=>h.setPicking(v),v=>h.setLooking(v),v=>{h.workshop.getState().current.committed=v;},v=>{h.setEditable(!v);}]) {
    set(true);h.canvas.events.wheel(wheel);set(false);assert.equal(h.adjustments,1);
  }
  h.canvas.events.wheel({...wheel,ctrlKey:true});assert.equal(h.adjustments,1);assert.equal(prevented,1);
});

test("trackpad bursts perform one combined scale and position validation per frame",async()=>{
  const h=harness();await h.selectDraft();h.workshop.group.children=[];h.setGround([{}]);
  const wheel={deltaY:-10,clientX:400,clientY:300,preventDefault(){},stopImmediatePropagation(){}};
  for(let i=0;i<10;i++)h.canvas.events.wheel(wheel);
  assert.equal(h.adjustments,0);h.hotbar.update(16);assert.equal(h.adjustments,1);assert.equal(h.moves,0);
  assert.ok(Math.abs(h.workshop.getState().current.scale[0]-1.1)<1e-12);
  assert.deepEqual([...h.workshop.getState().current.position],[0,0,0]);
  h.canvas.events.wheel(wheel);h.window.events.blur();h.hotbar.update(32);assert.equal(h.adjustments,1);
  h.canvas.events.wheel(wheel);h.document.hidden=true;h.document.events.visibilitychange();h.document.hidden=false;
  h.hotbar.update(40);assert.equal(h.adjustments,1);
  h.canvas.events.wheel(wheel);h.workshop.getState().current.id='different-draft';h.hotbar.update(48);assert.equal(h.adjustments,1);
});

test("detailed picking and pending XR own input and discard queued wheel changes",async()=>{
  for(const setGate of ['setPicking','setXRPending']) {
    const h=harness();await h.selectDraft();h.setGround([{distance:10}]);
    h.canvas.events.pointermove({clientX:400,clientY:300});
    h.canvas.events.wheel({deltaY:-100,clientX:400,clientY:300,preventDefault(){},stopImmediatePropagation(){}});
    h[setGate](true);assert.equal(h.hotbar.pointerContext().mode,'blocked');
    h.canvas.events.pointerdown({button:0,pointerType:'mouse',clientX:400,clientY:300});
    await h.hotbar.place({clientX:400,clientY:300});h.window.events.keydown({code:'KeyR',preventDefault(){}});
    h.hotbar.update(16);h[setGate](false);h.hotbar.update(32);
    assert.equal(h.adjustments,0);assert.equal(h.commits,0);assert.equal(h.removals,0);
  }
});
test("browser number shortcuts with Ctrl, Meta or Alt are not captured",()=>{
  const h=harness(); let prevented=0;
  for(const modifier of ["ctrlKey","metaKey","altKey"]) {
    h.window.events.keydown({code:"Digit0",[modifier]:true,preventDefault(){prevented++;}});
  }
  assert.equal(prevented,0); assert.equal(h.calls,0);
});

test("held STL can be placed with an empty ray, while off-canvas and invalid clicks are ignored",async()=>{
  const h=harness(), event={clientX:400,clientY:300};await h.selectDraft();
  h.workshop.group.children=[];
  assert.equal(h.hotbar.pointerContext(event).mode,"place");
  for(const invalid of [{clientX:NaN,clientY:100},{clientX:900,clientY:100}]) {await h.hotbar.place(invalid);assert.equal(h.commits,0);}
  h.setXR(true);assert.equal(h.hotbar.pointerContext(event).mode,"blocked");
  h.setXR(false);h.setEditable(false);assert.equal(h.hotbar.pointerContext(event),null);
  h.setEditable(true);h.workshop.group.children=[];await h.hotbar.place(event);assert.equal(h.commits,1);
  assert.deepEqual(h.workshop.getState().current.position,[0,0,-5]);
});

test("a visible roof or a student's placed work receives the ray before the ground",()=>{
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 20, 0), new THREE.Vector3(0, -1, 0));
  function box(y) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 2, 10), new THREE.MeshBasicMaterial());
    mesh.position.y=y; mesh.updateMatrixWorld();
    return mesh;
  }
  const grass=box(0), school=box(8), sculpture=box(14), ghost=box(17);
  ghost.userData.isDraft=true;
  const landmark=new THREE.Group();landmark.add(school);landmark.updateMatrixWorld();
  assert.equal(stlTarget(ray,[landmark,grass,ghost]).point.y,9);
  assert.equal(stlTarget(ray,[landmark,grass,sculpture,ghost]).point.y,15);
  landmark.visible=false;sculpture.visible=false;
  assert.equal(stlTarget(ray,[grass,landmark,sculpture,ghost]).point.y,1);
  assert.equal(stlTarget(ray,[landmark,ghost]).object,null);
});

test("an avatar owns a short click and cannot turn into an STL placement if the target moves", async () => {
  const h = harness(); await h.selectDraft();
  h.document.pointerLockElement = h.canvas;
  h.setGround([{ distance: 8, visible: true }]);
  h.workshop.group.children = [];
  const avatar = { id: "peer", distance: 2 };
  const event = button => ({ button, pointerId: 1, pointerType: "mouse", clientX: 400, clientY: 300 });
  const down = button => h.canvas.events.pointerdown(event(button));
  const up = button => h.window.events.pointerup(event(button));
  h.setAvatar(avatar); down(2); h.setAvatar(null); up(2);
  assert.equal(h.commits, 0);
  assert.deepEqual(h.punches, []);
  h.setAvatar(avatar); down(0); up(0);
  h.setAvatar(avatar); down(2); up(2);
  assert.deepEqual(h.punches, ["peer", "peer"]);
  assert.equal(h.commits, 0);
  h.setObstacles([{ distance: 1, visible: true }]);
  down(0); up(0);
  assert.equal(h.punches.length, 2);
  h.setAvatar(null); down(2); up(2);
  await new Promise(setImmediate);
  assert.equal(h.commits, 1);
});
