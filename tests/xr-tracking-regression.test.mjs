import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as THREE from "three";
import { stickAxes, updateFlight, resetFlight, createFlightState } from "../src/motion.js";
import * as navigation from "../src/xr-navigation.js";

// Exercise the actual main.js input/heading functions, not a duplicate model.
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const functions = main.slice(main.indexOf("function syncButtons(session)"), main.indexOf("function desktopMove(dt)"));
function fixture({leftVisible=true,rightVisible=true,free=true,pending=false}={}) {
  const sources = ["left","right"].map(handedness => ({handedness,gamepad:{axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false}))}}));
  const session = {visibilityState:"visible",inputSources:sources};
  const rig = new THREE.Group(), camera = new THREE.PerspectiveCamera(); rig.add(camera);
  const state = {free,ready:true};
  const controllers = sources.map((source,i)=>({visible:i===0?leftVisible:rightVisible,source}));
  const visits = [];
  const scope = { THREE, state, controllers, rig, camera, activityAllowed:true, simulationSeconds:0, xrExitPending:false,
    pendingXRView:null, xrMoveYaw:0, xrViewOrientation:new THREE.Quaternion(), xrPhysicalOrientation:new THREE.Quaternion(),
    xrTracking:{left:null,right:null,leftNeutral:false},
    renderer:{xr:{getSession:()=>session}}, previousButtons:new Map(), flight:createFlightState(), xrFlightStart:navigation.createXRFlightStart(),
    temp:new THREE.Vector3(), ...navigation, stickAxes,updateFlight,resetFlight,
    trackedControllerSource:controller=>controller.visible?controller.source:null,
    setFree:value=>{state.free=value;navigation.cancelXRFlightStart(scope.xrFlightStart);resetFlight(scope.flight);},
    cancelExitHold:()=>{}, exitHold:{},updateExitHold:()=>({progress:0}),vrReturnButton:{update:()=>{}},
    vrFieldPanel:{toggleExpanded:()=>{}}, returnTo2D:()=>{},goTo:(view)=>visits.push(view),viewpoints:{},constrainPosition:()=>{}
  };
  vm.createContext(scope);vm.runInContext(functions,scope); scope.syncButtons(session);
  const pose={orientation:{x:0,y:0,z:0,w:1}};
  if(pending) navigation.armXRFlightStart(scope.xrFlightStart);
  scope.xrMove(.01,100,pose);
  return {scope,state,controllers,sources,session,rig,pose,visits,step:(value=pose)=>scope.xrMove(.01,100,value)};
}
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
test("actual XR loop records horizontal gaze while paused before resuming with vertical gaze", () => {
  const f=fixture();f.state.free=false;
  const yaw=.7;
  f.step({orientation:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,yaw,0,"YXZ"))});
  assert.ok(Math.abs(f.scope.xrMoveYaw-yaw)<1e-8);
  f.sources[1].gamepad.buttons[5].pressed=true;f.sources[1].gamepad.axes[3]=-1;
  const vertical={orientation:new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2,yaw,0,"YXZ"))};
  f.step(vertical);
  assert.equal(f.state.free,true);
  assert.equal(f.rig.position.length(),0);
  f.step(vertical);
  assert.ok(Math.abs(f.rig.position.x + Math.sin(yaw)*.12)<1e-8);
  assert.ok(Math.abs(f.rig.position.z + Math.cos(yaw)*.12)<1e-8);
  assert.equal(f.rig.position.y,0);
});
