import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as THREE from "three";
import { clampPosition, stickAxes, updateFlight, resetFlight, createFlightState, flightConfig } from "../src/motion.js";
import * as navigation from "../src/xr-navigation.js";
import * as ground from "../src/xr-ground.js";

// Exercise the actual main.js input/heading functions, not a duplicate model.
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const takeControl = main.slice(main.indexOf("function takeMovementControl()"), main.indexOf("function followAccountPose("));
const functions = main.slice(main.indexOf("function syncButtons(session)"), main.indexOf("function desktopMove(dt)"));
function fixture({leftVisible=true,rightVisible=true,free=true,pending=false}={}) {
  const sources = ["left","right"].map(handedness => ({handedness,gamepad:{axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false}))}}));
  const session = {visibilityState:"visible",inputSources:sources};
  const rig = new THREE.Group(), camera = new THREE.PerspectiveCamera(); rig.add(camera);
  const state = {free,ready:true};
  const controllers = sources.map((source,i)=>({visible:i===0?leftVisible:rightVisible,source}));
  const visits = [];
  const scope = { THREE, state, controllers, rig, camera, activityAllowed:true, simulationSeconds:0, xrExitPending:false,
    pendingXRView:null, followingAccountPose:false, followingXRHead:null, xrMoveYaw:0, xrViewOrientation:new THREE.Quaternion(), xrPhysicalOrientation:new THREE.Quaternion(),
    xrTracking:{left:null,right:null,leftNeutral:false},gatherHint:"",
    renderer:{xr:{getSession:()=>session}}, previousButtons:new Map(), flight:createFlightState(), xrFlightStart:navigation.createXRFlightStart(),
    temp:new THREE.Vector3(), ...navigation, ...ground, stickAxes,updateFlight,resetFlight,flightConfig,
    xrGround:ground.createXRGroundState(), terrainOnlySample:()=>null,
    regionalPlacementEnvironment:Object.assign(()=>({error:"terrain unavailable"}),{sampleBuildingHeight:()=>null}),
    vrWorkshop:{isPicking:()=>false}, workshop:{group:{children:[]}}, occupiedCreationBoxes:()=>[],
    trackedControllerSource:controller=>controller.visible?controller.source:null,
    setFree:value=>{state.free=value;navigation.cancelXRFlightStart(scope.xrFlightStart);resetFlight(scope.flight);},
    cancelExitHold:()=>{}, exitHold:{},updateExitHold:()=>({progress:0}),vrReturnButton:{update:()=>{}},
    vrFieldPanel:{toggleExpanded:()=>{}}, returnTo2D:()=>{},goTo:(view)=>visits.push(view),viewpoints:{},constrainPosition:clampPosition
  };
  vm.createContext(scope);vm.runInContext(takeControl + functions,scope); scope.syncButtons(session);
  const pose={orientation:{x:0,y:0,z:0,w:1},position:{x:0,y:1.6,z:0}};
  if(pending) navigation.armXRFlightStart(scope.xrFlightStart);
  scope.xrMove(.01,100,pose);
  return {scope,state,controllers,sources,session,rig,pose,visits,step:(value=pose,now=100)=>scope.xrMove(.01,now,value)};
}
test("a neutral Quest follows the shared position until its right stick moves", () => {
  const f = fixture();
  f.scope.followingAccountPose = true;
  const start = f.rig.position.clone();
  f.step();
  assert.equal(f.scope.followingAccountPose, true);
  assert.deepEqual(f.rig.position.toArray(), start.toArray());
  f.sources[1].gamepad.axes[2] = 1;
  f.step();
  assert.equal(f.scope.followingAccountPose, false);
  assert.ok(f.rig.position.distanceTo(start) > 0);
});
test("actual XR loop does not treat B held through tracking loss as a new resume press", () => {
  for (const loss of ["head","left-controller","right-controller","visibility","alignment"]) {
    const f=fixture(); f.sources[1].gamepad.axes[3]=-1;
    if(loss==="left-controller") f.controllers[0].visible=false;
    if(loss==="right-controller") f.controllers[1].visible=false;
    if(loss==="visibility") f.session.visibilityState="visible-blurred";
    if(loss==="alignment") { f.scope.pendingXRView={}; f.state.free=false; }
    f.sources[1].gamepad.buttons[5].pressed=true;
    f.step(loss==="head"?null:f.pose);
    assert.equal(f.state.free,false,loss); assert.equal(f.rig.position.length(),0,loss);
    f.controllers[1].visible=true;
    f.session.visibilityState="visible"; f.scope.pendingXRView=null;
    f.step(); assert.equal(f.state.free,false,loss);assert.equal(f.rig.position.length(),0,loss);
    f.sources[1].gamepad.buttons[5].pressed=false;f.step();
    f.sources[1].gamepad.buttons[5].pressed=true;f.step();
    assert.equal(f.state.free,true,loss);
    assert.equal(f.rig.position.length(),0,"do not replay the interval spent paused");
    f.step();assert.ok(f.rig.position.length()>.1,loss);
  }
});
test("the actual XR loop starts with only a right controller and consumes a held B on acquisition", () => {
  const f=fixture({leftVisible:false,rightVisible:false,free:false,pending:true});
  assert.equal(f.scope.xrFlightStart.pending,true);
  f.sources[1].gamepad.axes[3]=-1;
  f.sources[1].gamepad.buttons[5].pressed=true;
  f.controllers[1].visible=true; f.step();
  assert.equal(f.state.free,false);
  assert.equal(f.scope.xrFlightStart.pending,true);
  assert.equal(f.rig.position.length(),0);
  f.sources[1].gamepad.buttons[5].pressed=false;
  f.sources[1].gamepad.axes[3]=0; f.step();
  assert.equal(f.state.free,true);
  f.sources[1].gamepad.axes[3]=-1; f.step();
  assert.ok(f.rig.position.z<-.1);
});
test("a left source acquired while moving cannot replay a held Y or stick before neutral", () => {
  const f=fixture({leftVisible:false});
  f.sources[1].gamepad.axes[3]=-1;
  f.sources[0].gamepad.axes[3]=-1;
  f.sources[0].gamepad.buttons[5].pressed=true;
  f.controllers[0].visible=true;
  f.step();f.step();
  assert.ok(f.rig.position.z<-.2);
  assert.equal(f.rig.position.y,0);
  assert.deepEqual(f.visits,[]);
  f.sources[0].gamepad.axes[3]=0;
  f.sources[0].gamepad.buttons[5].pressed=false;
  f.step();
  f.sources[0].gamepad.axes[3]=-1;
  f.sources[0].gamepad.buttons[5].pressed=true;
  f.step();
  assert.ok(f.rig.position.y>.05);
  assert.deepEqual(f.visits,["east"]);
});
test("grip and thumbstick clicks do not lock entry or the returning left stick", () => {
  for (const index of [1, 3]) {
    const f = fixture({leftVisible:false, rightVisible:false, free:false, pending:true});
    const [left, right] = f.sources.map(source => source.gamepad);
    left.buttons[index].pressed = right.buttons[index].pressed = true;
    f.controllers[1].visible = true;
    f.step();
    assert.equal(f.state.free, true);
    right.axes[3] = -1;
    f.controllers[0].visible = true;
    f.step();
    left.axes[3] = -1;
    f.step();
    assert.ok(f.rig.position.z < -.2 && f.rig.position.y > .05);
  }
});
test("tracking interruption needs centered sticks then a fresh command, in flight or on foot", () => {
  for (const hand of [0, 1]) for (const mode of ["flight", "walk"]) {
    const f = fixture();
    f.scope.terrainOnlySample = () => 16;
    f.rig.position.y = mode === "walk" ? 16 : 40;
    if (mode === "walk") Object.assign(f.scope.xrGround, { mode, floor:16, waitingForNeutral:true });
    const [left, right] = f.sources.map(source => source.gamepad);
    right.axes[3] = -1;
    f.controllers[hand].visible = false;
    f.step();
    assert.equal(f.state.free, false);
    f.controllers[hand].visible = true;
    left.axes[3] = -1;
    f.step();
    right.axes[3] = 0;
    f.step();
    assert.equal(f.state.free, false);
    left.axes[3] = 0;
    f.step(); f.step();
    assert.equal(f.state.free, false, "centering does not restart movement");
    assert.equal(f.rig.position.z, 0);
    right.axes[3] = -1;
    f.step(); f.step();
    assert.equal(f.state.free, true);
    assert.equal(f.scope.xrGround.mode, mode);
    assert.ok(f.rig.position.z < -.04 && f.rig.position.z >= -.121, "no accumulated travel");
  }
});
test("a newly tracked held left stick cannot trigger recovery after right-only centering", () => {
  const f = fixture();
  f.controllers[0].visible = false;
  f.step(); f.step();
  const left = f.sources[0].gamepad;
  left.axes[3] = -1;
  f.controllers[0].visible = true;
  f.step(); f.step();
  assert.equal(f.state.free, false);
  left.axes[3] = 0;
  f.step();
  left.axes[3] = -1;
  f.step(); f.step();
  assert.ok(f.rig.position.y > .05);
});
test("recovery hints reflect the required input and a held trigger cannot arm the stick", () => {
  const f = fixture();
  const right = f.sources[1].gamepad;
  f.controllers[1].visible = false;
  f.step();
  assert.equal(f.scope.xrMovementHint(), "右コントローラーを確認");
  f.controllers[1].visible = true;
  f.step();
  assert.equal(f.scope.xrMovementHint(), "スティックで再開");
  right.buttons[0].pressed = true;
  right.axes[3] = -1;
  f.step();
  assert.equal(f.scope.xrMovementHint(), "ボタンを離す");
  right.buttons[0].pressed = false;
  f.step();
  assert.equal(f.scope.xrMovementHint(), "スティックを離す");
  assert.equal(f.state.free, false);
  right.axes[3] = 0;
  f.step();
  assert.equal(f.scope.xrMovementHint(), "スティックで再開");
  f.scope.setFree(false);
  assert.equal(f.scope.xrMovementHint(), "右スティックを離す");
  f.step();
  assert.equal(f.scope.xrMovementHint(), "右スティックで移動");
});
test("a pause or tracking loss stays stopped until a fresh right stick command", () => {
  for (const cause of ["B", "hidden", "head", "invalid-pose", "stop"]) {
    const f = fixture();
    const right = f.sources[1].gamepad;
    if (cause === "B") {
      right.buttons[5].pressed = true; f.step();
      right.buttons[5].pressed = false; f.step();
    }
    f.controllers[0].visible = false;
    f.step(); f.step();
    if (cause === "hidden") {
      f.session.visibilityState = "visible-blurred"; f.step(); f.session.visibilityState = "visible";
    }
    if (cause === "head") f.step(null);
    if (cause === "invalid-pose") f.step({...f.pose, position:{x:0,y:NaN,z:0}});
    if (cause === "stop") f.scope.setFree(false);
    f.controllers[0].visible = true;
    f.step(); f.step();
    assert.equal(f.state.free, false, cause);
    assert.equal(f.rig.position.length(), 0, cause);
    right.axes[3] = -1;
    f.step(); f.step();
    assert.equal(f.state.free, true, cause);
    assert.ok(f.rig.position.z < -.1, cause);
  }
});
test("Mode 2 right stick always restarts level travel in four directions, independent of pitch and a held left input", () => {
  for (const pitch of [0, Math.PI/2, -Math.PI/2, .9]) {
    for (const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const f=fixture(), [left,right]=f.sources.map(s=>s.gamepad);
      f.rig.position.y=70;
      const yaw=.8;
      const pose=angle=>({...f.pose,orientation:new THREE.Quaternion().setFromEuler(new THREE.Euler(angle,yaw,0,"YXZ"))});
      f.step(pose(0));
      f.scope.setFree(false);
      left.axes[3]=-1;
      f.step(pose(pitch));
      assert.equal(f.state.free,false);
      right.axes[2]=x; right.axes[3]=y;
      f.step(pose(pitch)); f.step(pose(pitch));
      const {position:p}=f.rig;
      assert.ok(p.x*(x*Math.cos(yaw)+y*Math.sin(yaw))+p.z*(y*Math.cos(yaw)-x*Math.sin(yaw))>.1);
      assert.equal(p.y,70);
      left.axes[3]=right.axes[2]=right.axes[3]=0;
      f.step(pose(pitch));assert.equal(f.scope.flight.horizontalSpeed,0);
      left.axes[3]=-1;f.step(pose(pitch));assert.ok(p.y>70);
    }
  }
});
test("held right input cannot drift through a stop, lost head pose or hidden session", () => {
  for(const cause of ["stop","head","hidden","picking"]){
    const f=fixture(),right=f.sources[1].gamepad;
    right.axes[3]=-1;
    if(cause==="stop")f.scope.setFree(false);
    if(cause==="head")f.step(null);
    if(cause==="hidden"){f.session.visibilityState="hidden";f.step();f.session.visibilityState="visible";}
    if(cause==="picking"){f.scope.setFree(false);f.scope.vrWorkshop.isPicking=()=>true;}
    f.step();f.step();
    assert.equal(f.rig.position.length(),0,cause);
    right.axes[3]=0;f.step();
    right.axes[3]=-1;f.step();f.step();
    if(cause==="picking")assert.equal(f.rig.position.length(),0,cause);
    else assert.ok(f.rig.position.z<-.1,cause);
  }
});
test("after a landing a held descent cannot block a fresh right stick walk", () => {
  const f=fixture(),[left,right]=f.sources.map(s=>s.gamepad);
  f.scope.terrainOnlySample=()=>15;
  Object.assign(f.scope.xrGround,{mode:"walk",floor:15,waitingForNeutral:true});
  f.rig.position.y=15;left.axes[3]=1;f.step();
  right.axes[2]=1;f.step();f.step();
  assert.equal(f.rig.position.y,15);
  assert.ok(f.rig.position.x>.04);
});
test("actual XR loop records horizontal gaze while paused before resuming with vertical gaze", () => {
  const f=fixture();f.state.free=false;
  const yaw=.7;
  f.step({...f.pose,orientation:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,yaw,0,"YXZ"))});
  assert.ok(Math.abs(f.scope.xrMoveYaw-yaw)<1e-8);
  f.sources[1].gamepad.buttons[5].pressed=true;f.sources[1].gamepad.axes[3]=-1;
  const vertical={...f.pose,orientation:new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2,yaw,0,"YXZ"))};
  f.step(vertical);
  assert.equal(f.state.free,true);
  assert.equal(f.rig.position.length(),0);
  f.step(vertical);
  assert.ok(Math.abs(f.rig.position.x + Math.sin(yaw)*.12)<1e-8);
  assert.ok(Math.abs(f.rig.position.z + Math.cos(yaw)*.12)<1e-8);
  assert.equal(f.rig.position.y,0);
});

test("left stick descends at flight speed, then actual ground contact enables walking", () => {
  const f = fixture();
  const pose = {...f.pose,position:{x:.3,y:1.6,z:-.5}};
  f.rig.position.set(5,40,8);
  f.rig.rotation.y = .42;
  const viewer = () => f.rig.localToWorld(new THREE.Vector3(pose.position.x,pose.position.y,pose.position.z));
  const before = viewer();
  f.scope.terrainOnlySample = () => 16.5;
  f.scope.findXRLanding = (x,z) => {
    assert.equal(x,before.x);
    assert.equal(z,before.z);
    return 16.5;
  };
  const [left,right] = f.sources.map(source => source.gamepad);
  left.axes[3] = 1;
  f.step(pose);
  assert.ok(Math.abs(f.rig.position.y - 39.94) < 1e-8);
  assert.equal(f.scope.xrGround.mode,"flight");
  f.rig.position.y = 16.55;
  f.step(pose);
  assert.equal(f.state.free,true);
  assert.equal(f.scope.xrGround.mode,"walk");
  assert.equal(f.scope.xrGround.message,"着地 · スティックを離す");
  assert.equal(f.rig.position.y,16.5);
  assert.equal(f.rig.rotation.y,.42);
  assert.equal(viewer().x,before.x);
  assert.equal(viewer().z,before.z);
  assert.ok(Math.abs(viewer().y - 18.1) < 1e-8);
  right.axes[3] = -1;
  f.step(pose);
  assert.equal(f.scope.xrGround.mode,"walk");
  assert.equal(viewer().x,before.x);
  assert.equal(viewer().z,before.z);
  right.axes[3] = left.axes[3] = 0;
  f.step(pose);
  right.axes[3] = -1;
  f.step(pose);
  assert.ok(Math.abs(Math.hypot(viewer().x - before.x,viewer().z - before.z) - .043) < 1e-8);
  assert.equal(f.rig.position.y,16.5);
  right.axes[3] = 0;
  left.axes[3] = -1;
  f.step(pose);
  assert.equal(f.scope.xrGround.mode,"flight");
  assert.ok(Math.abs(f.rig.position.y - 16.56) < 1e-8);
});

test("descending with no verified terrain preserves altitude and flight mode", () => {
  const f = fixture();
  f.rig.position.set(5,40,8);
  f.sources[0].gamepad.axes[3] = 1;
  f.step();
  assert.deepEqual(f.rig.position.toArray(),[5,40,8]);
  assert.equal(f.state.free,true);
  assert.equal(f.scope.xrGround.mode,"flight");
  assert.equal(f.scope.xrGround.message,"地面を確認できません");
  f.sources[0].gamepad.axes[3] = 0;
  f.step(f.pose,2600);
  assert.equal(f.scope.xrGround.message,"");
});

test("right A keeps the original sightseeing viewpoint sequence, even while paused", () => {
  const f = fixture({free:false});
  f.scope.viewpoints = { overview: {}, east: {}, castle: {} };
  f.state.current = "east";
  f.scope.goTo = view => { f.visits.push(view); f.state.current = view; };
  const a = f.sources[1].gamepad.buttons[4];
  a.pressed = true;
  f.step();
  f.step();
  a.pressed = false;
  f.step();
  a.pressed = true;
  f.step();
  assert.deepEqual(f.visits,["castle","overview"]);
  assert.equal(f.rig.position.length(),0);
  assert.equal(f.state.free,false);
  assert.equal(f.scope.xrGround.mode,"flight");
});

test("level flight into gently rising ground walks from the actual contact point", () => {
  const f = fixture();
  f.rig.position.y = 16.17;
  f.scope.terrainOnlySample = (_x,z) => 16 - z / 2;
  f.scope.findXRLanding = (x,z) => ground.sampleXRFootHeight(f.scope.terrainOnlySample,x,z);
  const right = f.sources[1].gamepad;
  right.axes[3] = -1;
  f.step();
  assert.equal(f.scope.xrGround.mode,"walk");
  assert.ok(f.rig.position.z < 0 && f.rig.position.z > -.12);
  assert.ok(f.rig.position.y <= 16.17 && f.rig.position.y > 16.165);
  const contact = f.rig.position.clone();
  f.step();
  assert.ok(f.rig.position.equals(contact));
});

test("a roof stops downward motion without causing walk or altitude snaps", () => {
  const f = fixture();
  f.scope.terrainOnlySample = () => 16.5;
  f.scope.regionalPlacementEnvironment.sampleBuildingHeight = () => 25;
  f.scope.findXRLanding = () => assert.fail("a roof must never count as ground contact");
  f.rig.position.y = 25.02;
  f.sources[0].gamepad.axes[3] = 1;
  f.step();
  f.step();
  assert.equal(f.rig.position.y,25);
  assert.equal(f.scope.xrGround.mode,"flight");
  assert.equal(f.scope.xrGround.message,"建物を避けて着地");
  f.sources[0].gamepad.axes[3] = -1;
  f.step();
  assert.ok(Math.abs(f.rig.position.y - 25.06) < 1e-8);
});

test("higher terrain streaming beneath a flight never pops the viewer upward", () => {
  const f = fixture();
  f.rig.position.y = 15;
  f.scope.terrainOnlySample = () => 16.5;
  f.scope.findXRLanding = () => assert.fail("below-ground descent never starts walking");
  f.sources[0].gamepad.axes[3] = 1;
  f.step();
  assert.equal(f.rig.position.y,15);
  assert.equal(f.scope.xrGround.mode,"flight");
  assert.equal(f.scope.xrGround.message,"左スティックで上昇");
});

test("walking from outside the fallback bounds does not snap to the boundary", () => {
  const f = fixture();
  f.rig.position.set(0,16.5,350);
  Object.assign(f.scope.xrGround,{mode:"walk",floor:16.5});
  f.scope.terrainOnlySample = () => 16.5;
  const right = f.sources[1].gamepad;
  right.axes[3] = 1;
  f.step();
  assert.equal(f.rig.position.z,350);
  right.axes[3] = -1;
  f.step();
  assert.ok(Math.abs(f.rig.position.z - (350 - .043)) < 1e-8);
  assert.equal(f.rig.position.y,16.5);
});
