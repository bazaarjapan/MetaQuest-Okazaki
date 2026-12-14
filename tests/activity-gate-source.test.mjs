import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import { blocksWorldKeyboard } from '../src/creative-controls.js';
test('fatal activity lock clears authoritative input flag even if XR end rejects',async()=>{
  const source=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
  const body=source.match(/const activityGate = createActivityGate\(\{ onOpen:[^\n]+onLock: \(\) => \{([\s\S]*?)\n\} \}\);/)[1];
  let ended=0,cleared=0;
  const context=vm.createContext({activityAllowed:true,controls:{enabled:true},setFree(value){assert.equal(value,false);cleared++;},
    document:{querySelectorAll:()=>[],fullscreenElement:null},renderer:{xr:{getSession:()=>({end(){ended++;return Promise.reject(Error('device failure'));}})}}});
  vm.runInContext(body,context);await Promise.resolve();
  assert.equal(context.activityAllowed,false);assert.equal(context.controls.enabled,false);assert.equal(ended,1);assert.equal(cleared,1);
});

test('unlocking or reconnecting always requires explicit movement restart',async()=>{
  const source=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
  const fn=source.slice(source.indexOf('function syncActivityGate()'),source.indexOf('function adoptSchoolPose()'));
  for(const [mobile,dialog,expected] of [[true,false,false],[false,true,false],[false,false,false]]) {
    let movement, chatAvailable;
    const context=vm.createContext({activityAllowed:false,activityGate:{update:()=>true},schoolState:{},state:{ready:true,xr:false},
      ownAvatar:{group:{}},controls:{},creative:{getState:()=>({mode:'creative'})},adaptiveUi:{getState:()=>({mobile})},
      document:{querySelector:()=>dialog?{}:null},setFree:value=>{movement=value;},checkVR(){},
      syncChatAvailability(){chatAvailable=context.activityAllowed;}});
    vm.runInContext(fn+';syncActivityGate();',context);
    assert.equal(context.activityAllowed,true);assert.equal(movement,expected,`mobile=${mobile} dialog=${dialog}`);
    assert.equal(chatAvailable,true);
  }
});

test('the first fresh W can restart an active 2D classroom after a safety pause', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const handlersSource = source.slice(source.indexOf('const desktopDirections ='),
    source.indexOf('window.addEventListener("keyup"'));
  const activation = source.match(/function activateCreativeInput\(\) \{[\s\S]*?^\}/m)[0];
  const handlers = [];
  const state = { ready: true, free: false, xr: false };
  let menuOpen = false, modalOpen = false, pulses = 0, mode = 'creative';
  const button = { matches: selector => selector === 'button' };
  const document = { hidden: false, activeElement: button, querySelector: () => modalOpen ? {} : null };
  const canvas = { focus() { document.activeElement = canvas; } };
  const keys = new Set();
  const context = vm.createContext({
    window: { addEventListener: (_, listener) => handlers.push(listener) },
    state, document, xrEntering: false, activityAllowed: true, followingAccountPose: true, keys, blocksWorldKeyboard,
    renderer: { domElement: canvas }, adaptiveUi: { getState: () => ({ open: menuOpen }) },
    workshop: { isPicking: () => false }, creative: { getState: () => ({ mode }),
      step(dt, options) { assert.equal(dt, 0); assert.equal(options.enabled, true); assert.equal(options.following, true); pulses++; } },
    setFree(value, options) { assert.equal(options.preserveView, true); state.free = value; },
  });
  vm.runInContext(activation + handlersSource, context);
  const press = patch => {
    const event = { code: 'KeyW', target: document.activeElement,
      preventDefault() { this.defaultPrevented = true; }, ...patch };
    for (const handler of handlers) handler(event);
  };
  press({ repeat: true });
  assert.equal(state.free, false);
  modalOpen = true; press(); modalOpen = false;
  menuOpen = true; press(); menuOpen = false;
  press({ isComposing: true });
  state.xr = true; press(); state.xr = false;
  assert.equal(state.free, false);
  assert.equal(pulses, 0);
  press();
  assert.equal(state.free, true);
  assert.equal(document.activeElement, canvas);
  assert.equal(pulses, 1);
  mode = 'drone'; state.free = false;
  press();
  assert.equal(state.free, true);
  assert.equal(keys.has('KeyW'), true);
});
