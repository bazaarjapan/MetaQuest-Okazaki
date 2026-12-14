import { createAvatarLabel } from "./avatar-label.js";
import { createStationLandmark } from "./station-landmark.js";
import { createStationSurveyVisual } from "./station-survey.js";
import { createCastleLandmark } from "./castle-landmark.js";
import { createHigashiLandmark, createHigashiTownLandmark } from "./higashi-landmark.js";
import { supportsHigashiReplacement } from "./higashi-survey.js";
import { createOkashoLandmark } from "./okasho-landmark.js";
import { supportsOkashoReplacement } from "./okasho-survey.js";
import { createOkazakiParkLandmark } from "./okazaki-park-landmark.js";
import { supportsParkReplacement } from "./okazaki-park-survey.js";
import { createCastleGuide } from "./castle-guide.js";
import { castleGuideCopy } from "./castle-guide-copy.js";
import { matchesCastleTile } from "./castle-site.js";
import { createStationDistrict, stationDistrictHalfWidth } from "./station-district.js";
import {createCitySurfaceMap,applyCityGroundMaterial} from './city-surface-map.js';
import { loadLandCover } from "./land-cover.js";
import { createLocationHud } from "./location-hud.js";
import * as THREE from "three";
import "./xr-dev.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  viewpoints, clampPosition, stickAxes, flightConfig, movementFrameSeconds,
  createFlightState, resetFlight, updateFlight,
} from "./motion.js";
import { createControllerHud } from "./controller-hud.js";
import { createXRStickGuide } from "./xr-stick-guide.js";
import { qualityProfile, readQuality, saveQuality } from "./quality.js";
import { createRegionStreamer } from "./region-stream.js";
import { createRegionalPlacementEnvironment } from "./placement-region.js";
import { findWorkLanding, findGatherLanding } from "./workshop-landing.js";
import {createNearField} from './near-field.js';
import {createVectorStreets} from './vector-streets.js';
import {createTerrainSampler} from './ground-sampler.js';
import { clampToRegion, regionProfiles } from "./region-plan.js";
import { drawRegionMap, mapToWorld } from "./region-map.js";
import { createAdaptiveUi } from "./ui-layout.js";
import { createTouchControls } from "./touch-controls.js";
import { createVRFieldPanel, fieldRegionMapRect } from "./vr-field-panel.js";
import { createExitHold, updateExitHold, cancelExitHold } from "./xr-exit-hold.js";
import { horizontalViewAxes, createXRFlightStart, armXRFlightStart, cancelXRFlightStart,
  pollXRFlightStart, pollXRStickRecovery, pollXRPlaneStart, neutralXRGamepad, xrActionPressed, xrSticksCentered } from "./xr-navigation.js";
import { createXRGroundState, findXRLanding, findXRLevelContact, sampleXRFootHeight, sampleXRWalkHeight, showXRGroundMessage, xrWalkSpeed } from "./xr-ground.js";
import { captureView, captureXRView, alignRigToView, resolveXRExitView, resolveXREntryView } from "./vr-view.js";
import { createSurfaceIndex } from "./placement.js";
import { createWorkshop } from "./workshop.js";
import { blocksWorldKeyboard, createCreativeControls, constrainCreativeFeet, readControlMode, controlPreferenceKey, initialPCMovement, sampleGroundFootprint, isQuestBrowser } from "./creative-controls.js";
import { createBlockAvatar } from "./block-avatar.js";
import { createAvatarEditor } from "./avatar-editor.js";
import { createSchoolClient } from "./school-client.js";
import { createSchoolChat } from "./school-chat.js";
import { createSchoolUI } from "./school-ui.js";
import { createActivityGate } from "./activity-gate.js";
import { readFieldStyle,FIELD_STYLE_KEY,createFieldBuildingMaterial,gameTerrainFile,isCoreBuildingPart } from "./field-style.js";
import { createFacadeAtlas } from "./facade-material.js";
import { createFacadeDecorator } from "./facade-decorator.js";
import { createHotbar } from "./hotbar.js";
import { createHeldSTL } from "./held-stl.js";
import { createSchoolPresence } from "./school-presence.js";
import { createVRWorkshop } from "./vr-workshop.js";
import { createVRControllerPointer } from "./vr-controller-pointer.js";
import { createStreetScenery } from "./street-scenery.js";
import { createAmbientTraffic } from "./ambient-traffic.js";
import { createStreetKitLoader } from "./street-kit.js";
import { createMovementAudio } from "./movement-audio.js";
import { createCitySky } from "./city-atmosphere.js";
import { createCityLight } from "./city-light.js";
import { createWorldRadar } from "./world-radar.js";
import { createExhibitLabels } from "./exhibit-labels.js";
import "./style.css";
import "./layout.css";
import "./hotbar.css";
import "./location-hud.css";
import "./street.css";
import "./quick-help.css";

const $ = (s) => document.querySelector(s),
  viewport = $("#viewport");
const questBrowser = isQuestBrowser(navigator.userAgent);
const locationHud = createLocationHud($("#current-location"), $("#current-location-detail"));
let stationPosition = null;
$("#device-control-note").hidden = !questBrowser;
let activityAllowed = false;
const activityGate = createActivityGate({ onOpen: role => schoolUI?.open(role), onLock: () => {
  activityAllowed = false;
  setFree(false); controls.enabled = false;
  for (const dialog of document.querySelectorAll("dialog[open]:not(#school-dialog)")) dialog.close();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  const session = renderer.xr.getSession();
  if (session) session.end().catch(() => { /* Inputs remain locked even if ending XR fails. */ });
} });
const adaptiveUi = createAdaptiveUi({ isEscapeReserved: () => state.xr || xrEntering || workshop.isPicking() });
const touchControls = createTouchControls(viewport);
let touchUiKey = "";
let mobileAvatarControls = true;
function syncTouchControls() {
  const ui = adaptiveUi.getState();
  if (creative && ui.mobile && !mobileAvatarControls && !state.xr && !xrEntering && !creative.getState().suspendedXR && creative.getState().mode === "creative") {
    creative.setMode("drone"); setFree(false);
    $("#control-mode").value = "drone"; $("#creative-help").hidden = true;
  }
  const enabled = activityAllowed && ui.mobile && state.free && !state.xr && !xrEntering && !ui.open && !workshop.isPicking() && !document.querySelector("dialog[open]");
  touchControls.setEnabled(enabled);
  const key = `${enabled}:${state.free}`;
  if (key !== touchUiKey) {
    touchUiKey = key;
    document.body.dataset.touchFlight = String(enabled);
    $("#mobile-flight").setAttribute("aria-pressed", String(state.free));
    $("#mobile-flight").textContent = state.free ? "移動 ON" : "移動 OFF";
  }
}
let preferenceStorage;
try { preferenceStorage = window.localStorage; } catch { /* Optional preference only. */ }
let quality = readQuality(preferenceStorage);
let fieldStyle=readFieldStyle(preferenceStorage),fieldManifest=null;
const fieldStyleNote = $('#field-style-note');
const gameStyleDescription = fieldStyleNote.textContent;
const photoStyleDescription = '航空写真と元の建物の色で表示します。';
if (fieldStyle === 'photo') fieldStyleNote.textContent = photoStyleDescription;
const fieldUniform={value:fieldStyle==='game'?1:0};
const facadeAtlas=createFacadeAtlas();
const decorateBuilding = createFacadeDecorator(THREE);
if(fieldStyle==='game')void facadeAtlas.load();
const eveningUniform={value:0};
const state = {
  ready: false,
  current: "overview",
  free: false,
  xr: false,
  error: null,
  triangles: 0,
  parts: 0,
  qualityLoading: false,
  regionReady: false,
  regionError: null,
};
let initialMovementInterrupted = false;
const scene = new THREE.Scene();
let stationSurveyVisual = null;
const stationLandmark = createStationLandmark(scene, async () => {
  const [{ GLTFLoader }, data] = await Promise.all([
    import("three/addons/loaders/GLTFLoader.js"),
    fetchChecked("/station/okazaki-station.glb?v=concourse-2026", "buffer"),
  ]);
  return (await new GLTFLoader().parseAsync(data, "/station/")).scene;
}, visible => {
  if (visible && !stationSurveyVisual) {
    stationSurveyVisual = createStationSurveyVisual(city.getObjectByName("Mesh-001"));
  }
  stationSurveyVisual?.setVisible(visible, quality.id !== "performance");
  cityLight.invalidate();
});
scene.background = new THREE.Color("#dce9ee");
scene.fog = new THREE.Fog("#dce9ee", 800, 1700);
const citySky=createCitySky(THREE,scene);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2300),
  rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
let renderer, controls;
try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
} catch (e) {
  fail(
    new Error(
      "この端末で3D表示を開始できませんでした。ブラウザーの更新、または別のPCでお試しください。",
    ),
  );
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.dpr));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const citySurfaceMap=createCitySurfaceMap(renderer,{loadCover:loadLandCover});
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
renderer.xr.setFramebufferScaleFactor(quality.xrScale);
renderer.xr.setFoveation(quality.foveation);
viewport.prepend(renderer.domElement);
renderer.domElement.setAttribute("aria-label", "岡崎駅周辺の3D街並み");
controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 12;
controls.maxDistance = 1100;
controls.maxPolarAngle = Math.PI * 0.485;
const cityLight = createCityLight(scene, renderer);
const city = new THREE.Group();
scene.add(city);
const regionGroup = new THREE.Group();
regionGroup.name = "streamed-okazaki-region";
scene.add(regionGroup);
const regionStreamer = createRegionStreamer(THREE, regionGroup,{fieldUniform,eveningUniform,citySurfaceUniforms:citySurfaceMap.uniforms,
  facadeUniforms:facadeAtlas.uniforms,decorateBuilding,
  terrainLimit:q=>fieldStyle==='game'?Math.min(q==='high'?16:9,8):(q==='high'?16:9),
  terrainAnisotropy:()=>Math.min(quality.anisotropy,renderer.capabilities.getMaxAnisotropy()),
  terrainTexture:tile=>({url:fieldStyle==='game'&&fieldManifest?.region[tile.id]
    ? `/field/${fieldManifest.region[tile.id].file}`:`/region/${tile.texture}`})});
const castleLandmark = createCastleLandmark(scene, { onVisibility: regionStreamer.setCastleReplacement });
const higashiLandmark = createHigashiLandmark(scene, { onVisibility: regionStreamer.setHigashiReplacement });
const higashiTown = createHigashiTownLandmark(scene);
const okashoLandmark = createOkashoLandmark(scene, { onVisibility: regionStreamer.setOkashoReplacement });
const okazakiPark = createOkazakiParkLandmark(scene, { onVisibility: regionStreamer.setParkReplacement });
const nearField=createNearField(THREE,{maxAnisotropy:renderer.capabilities.getMaxAnisotropy(),citySurfaceUniforms:citySurfaceMap.uniforms,gameUniform:fieldUniform});
const stationDistrict = createStationDistrict(scene, { hasBuilding: regionStreamer.hasBuilding, onShadowChange: cityLight.invalidate });
let regionManifest = null, regionUiTime = 0, castleSiteReady = false, higashiSiteReady = false, okashoSiteReady = false, parkSiteReady = false;
const textures = new Map();
let detail = null, terrainMesh = null, terrainFile = "Texture-001.png";
const raycaster = new THREE.Raycaster(),
  down = new THREE.Vector3(0, -1, 0),
  temp = new THREE.Vector3();
const keys = new Set();
let frameTime = null,
  nextGroundCheck = 0,
  ground = 16.5;
const controllers = [],
  previousButtons = new Map();
const controllerPointers = {
  left: createVRControllerPointer(THREE, { parent: scene, handedness: "left" }),
  right: createVRControllerPointer(THREE, { parent: scene, handedness: "right" }),
};
const controllerRaycaster = new THREE.Raycaster();
const hoveredHands = { left: null, right: null };
function hideControllerPointers() { controllerPointers.left.hide(); controllerPointers.right.hide(); }
function controllerInteractionActive(session = renderer.xr.getSession()) {
  return activityAllowed && state.xr && !xrExitPending && !pendingXRView && session?.visibilityState === "visible";
}
function trackedControllerSource(controller, session) {
  const source = controller.userData.inputSource;
  if (!controller.visible || source?.targetRayMode !== "tracked-pointer" ||
      (source.handedness !== "left" && source.handedness !== "right")) return null;
  for (const live of session?.inputSources ?? []) if (live === source) return source;
  return null;
}
function setControllerRay(controller) {
  controller.updateWorldMatrix(true, false);
  const { origin, direction } = controllerRaycaster.ray;
  origin.setFromMatrixPosition(controller.matrixWorld);
  direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
  return Number.isFinite(origin.x) && Number.isFinite(origin.y) && Number.isFinite(origin.z) &&
    Number.isFinite(direction.x) && Number.isFinite(direction.y) && Number.isFinite(direction.z) && direction.lengthSq() > 0;
}
function updateControllerPointer(controller, source, hit, time) {
  return controllerPointers[controller.userData.handedness].update({ enabled: true,
    origin: controllerRaycaster.ray.origin, direction: controllerRaycaster.ray.direction,
    hit, pressed: Boolean(source.gamepad?.buttons[0]?.pressed), time });
}
function acceptedControllerSelection(controller, source, session) {
  if (!controllerInteractionActive(session) || renderer.xr.getSession() !== session ||
    trackedControllerSource(controller, session) !== source) return;
  controllerPointers[source.handedness].flash(performance.now());
  const actuator = source.gamepad?.hapticActuators?.[0];
  if (typeof actuator?.pulse === "function") {
    try { Promise.resolve(actuator.pulse(.25, 25)).catch(() => {}); } catch { /* Haptics are optional. */ }
  }
}
const flight = createFlightState();
const xrFlightStart = createXRFlightStart(), xrViewOrientation = new THREE.Quaternion(), xrPhysicalOrientation = new THREE.Quaternion();
const xrTracking = { left: null, right: null, leftNeutral: false };
const xrGround = createXRGroundState();
let xrMoveYaw = 0;
const schoolClient = createSchoolClient({ onGather: gatherAtWork });
let schoolState = schoolClient.getState();
let schoolUI;
let placementEnvironment = { terrain: null, obstacles: [], bounds: [-320, -381, 315, 372], terrainMeshes: [] };
const regionalPlacementEnvironment=createRegionalPlacementEnvironment({getCore:()=>placementEnvironment,getManifest:()=>regionManifest,getMeshes:()=>regionStreamer.getMeshes()});
const stlPlacementEnvironment=candidate=>regionalPlacementEnvironment(candidate,{includeBuildings:false});
const streetScenery=createStreetScenery({scene,getEnvironment:regionalPlacementEnvironment,onShadowChange:cityLight.invalidate});
const vectorStreets=createVectorStreets({scene,citySurfaceUniforms:citySurfaceMap.uniforms,getIndex:mesh=>mesh===terrainMesh?placementEnvironment.terrain:null});
const ambientTraffic=createAmbientTraffic({scene,getEnvironment:regionalPlacementEnvironment});
const streetKit = createStreetKitLoader(geometries => {
  streetScenery.setKit(geometries);
  ambientTraffic.setKit(geometries);
});
const movementAudio=createMovementAudio({storage:preferenceStorage,isAllowed:()=>activityAllowed});
let ambientMotion=true;
try{const saved=preferenceStorage?.getItem('okazaki-ambient-motion');ambientMotion=saved===null||saved===undefined?!matchMedia('(prefers-reduced-motion: reduce)').matches:saved!=='false';}catch{}
$('#ambient-motion').checked=ambientMotion;
$('#ambient-motion').onchange=event=>{ambientMotion=event.target.checked;try{preferenceStorage?.setItem('okazaki-ambient-motion',String(ambientMotion));}catch{}};
const initialSound=movementAudio.getState();$('#movement-sound').checked=initialSound.enabled;$('#movement-volume').value=String(initialSound.volume*100);$('#movement-volume-value').textContent=`${Math.round(initialSound.volume*100)}%`;
const changeSound=()=>{const volume=Number($('#movement-volume').value)/100;movementAudio.setSettings({enabled:$('#movement-sound').checked,volume});$('#movement-volume-value').textContent=`${Math.round(volume*100)}%`;};
$('#movement-sound').onchange=changeSound;$('#movement-volume').oninput=changeSound;
document.addEventListener('visibilitychange',()=>{if(document.hidden)movementAudio.stop();});
const exhibitLabels=createExhibitLabels(scene);
const workshop = createWorkshop(THREE, { scene, renderer, domElement: renderer.domElement, camera,
  getPlacementSurfaces: () => [city, regionGroup, ...scene.children.filter(child => child.userData.stlPlacementSurface)],
  getViewPosition: userPosition,
  getStation: () => stationPosition, onLocate: locateWorkshopObject,
  schoolClient, isXR: () => state.xr,
  onStartPicking: () => adaptiveUi.close({ restoreFocus: false }),
  onRequireLogin: () => schoolUI?.open(),
  onChange: () => { renderer.shadowMap.needsUpdate = true; } });
const hotbar = createHotbar({ workshop, preferenceStorage, getUser: () => schoolState.user, scene, camera, canvas: renderer.domElement,
  getEnvironment: stlPlacementEnvironment, getObstacles: () => [...city.children.filter(mesh=>mesh!==terrainMesh), ...regionStreamer.getCameraMeshes().filter(mesh=>mesh.userData.regionType==='building')],
  pickAvatar: (ray) => presence.pickAvatar(ray, { position: userPosition().toArray(), yaw: playerYaw() }),
  onPunch: (targetId) => punch(false, targetId),
  isXR: () => state.xr, isXRPending: () => xrEntering || creative?.getState().suspendedXR, menu: adaptiveUi,
  onActivate: () => {
    if (!activityAllowed || !state.ready || adaptiveUi.getState().mobile || questBrowser ||
        creative?.getState().mode !== "creative" || state.xr || xrEntering || creative.getState().suspendedXR ||
        document.hidden || workshop.isPicking() || adaptiveUi.getState().open || document.querySelector("dialog[open]")) return;
    if (!state.free) setFree(true);
    activateCreativeInput();
  },
  isLooking: () => creative?.getState().mouseIntent === "look",
  isCreative: () => creative?.getState().mode === "creative" });
const ownAvatar = createBlockAvatar(THREE);
const avatarPunchButton = $("#avatar-punch"), mobilePunchButton = $("#mobile-avatar-punch"), avatarPunchFeedback = $("#avatar-punch-feedback");
let punchFeedbackTimer = null;
const ownAvatarLabel = createAvatarLabel(THREE, { parent: ownAvatar.group });
let ownIdentity = null, ownColor = null;
scene.add(ownAvatar.group);
const heldSTL = createHeldSTL({ avatar: ownAvatar, camera });
renderer.domElement.tabIndex = 0;
let creative = null;
function activateCreativeInput() {
  creative.step(0, { enabled: state.free, blocked: false, xr: false, following: followingAccountPose });
}
renderer.domElement.addEventListener("wheel", event => {
  if (followingAccountPose && controls.enabled && controls.enableZoom && event.deltaY &&
      creative?.getState().mode === "drone") takeMovementControl();
}, { passive: true });
renderer.domElement.addEventListener("pointermove", event => {
  if (followingAccountPose && controls.enabled && creative?.getState().mode === "drone" &&
      event.buttons && (event.movementX || event.movementY)) takeMovementControl();
});
renderer.domElement.addEventListener("pointerdown", () => {
  if (!activityAllowed || workshop.isPicking()) return;
  if (creative?.getState().mode === "creative" && !state.xr && !document.querySelector("dialog[open]")) {
    adaptiveUi.close(); renderer.domElement.focus();
    if (schoolClient.getState().singleClassroom) {
      setFree(true); activateCreativeInput();
    }
  }
});
const terrainOnlySample=createTerrainSampler(()=>[terrainMesh,...regionStreamer.getGroundMeshes()],
  {getIndex:mesh=>mesh===terrainMesh?placementEnvironment?.terrain:null});
const castleGuide = createCastleGuide(THREE, { scene, heightAt: terrainOnlySample });
const guideTalk = $("#castle-guide-talk"), guideDialog = $("#castle-guide-dialog");
let vrGuideOpen = false;
$("#castle-guide-title").textContent = castleGuideCopy.title;
$("#castle-guide-greeting").textContent = castleGuideCopy.greeting;
for (const fact of castleGuideCopy.facts) {
  const term = document.createElement("dt"), description = document.createElement("dd");
  term.textContent = fact.title;
  description.textContent = fact.text;
  $("#castle-guide-facts").append(term, description);
}
guideTalk.onclick = () => {
  if (!activityAllowed || state.xr || xrEntering || guideTalk.hidden ||
      document.querySelector("dialog[open]") || !castleGuide.getState().nearby) return;
  setFree(false);
  guideDialog.showModal();
};
window.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.repeat || guideTalk.hidden ||
      document.pointerLockElement !== renderer.domElement) return;
  event.preventDefault();
  guideTalk.click();
});
guideDialog.addEventListener("close", () => {
  if (!guideTalk.hidden && !state.xr) guideTalk.focus({ preventScroll: true });
});
creative = createCreativeControls(THREE, { camera, rig, domElement: renderer.domElement,
  getControls: () => controls, avatar: ownAvatar, groundHeight: (x,z)=>sampleGroundFootprint(terrainOnlySample,x,z),
  cameraGroundHeight:terrainOnlySample,
  cameraObstacles: () => [...city.children, ...regionStreamer.getCameraMeshes()],
  onChange: () => syncAvatarViewButtons(), onMovementInput: takeMovementControl,
  onFlightClick: (event, targetId) => { void hotbar.place(event, targetId); },
  getPointerContext: (event, options) => hotbar.pointerContext(event, options),
  onPointerActivate: () => {
    if (!activityAllowed || state.xr || xrEntering || workshop.isPicking() || adaptiveUi.getState().open || document.querySelector("dialog[open]")) return;
    renderer.domElement.focus(); if (!state.free) setFree(true);
    activateCreativeInput();
  },
  constrainPosition: (feet) => constrainCreativeFeet(feet, constrainPosition) });
$("#control-mode").onchange = (event) => {
  if (state.xr || xrEntering || creative.getState().suspendedXR) { event.target.value = creative.getState().mode; return; }
  const mobile = adaptiveUi.getState().mobile;
  if (mobile || questBrowser) mobileAvatarControls = event.target.value === "creative";
  setFree(false); creative.setMode(event.target.value);
  try { if (!mobile && !questBrowser) preferenceStorage?.setItem(controlPreferenceKey, event.target.value); } catch { /* Optional preference. */ }
  syncMovementHelp();
  $("#canvas-hint").textContent = event.target.value === "creative"
    ? "WASD：移動 · Z長押し：ロケット · X：停止 · F5：視点 · Esc：メニュー" : "ドラッグで回転 · ホイールで拡大";
};
function syncAvatarViewButtons() {
  avatarPunchButton.hidden = mobilePunchButton.hidden = !activityAllowed || state.xr || xrEntering;
  mobilePunchButton.disabled = adaptiveUi.getState().open;
  const current = creative?.getState();
  const hint = $("#rocket-hint");
  if (hint) hint.hidden = !state.ready || state.xr || current?.mode !== "creative";
  if (hint && current?.mode === "creative") {
    const text = current.wingFlight ? `${current.animation === "boost" ? "ロケット推進" : "滑空"} · ${Math.round(current.wingSpeed)}m/s · ${current.pointerLocked ? "マウス" : "右ドラッグ"}：方向 · ${current.fastClimb ? "高速上昇 36m/s" : "Space：上昇 / 2回＋保持：高速上昇"} · Z：加速 · X：停止` :
      "Z長押し：ロケット · Space：上昇 · X：空中停止 · F5：視点";
    if (hint.textContent !== text) hint.textContent = text;
  }
  const label = current?.mode === "creative" ? { first: "一人称", back: "三人称・後ろ", front: "三人称・前" }[current.viewMode] : "一人称";
  for (const [id, text] of [["avatar-view", `視点：${label}`], ["mobile-avatar-view", label]]) {
    const button = $(`#${id}`); if (!button) continue;
    if (button.textContent !== text) button.textContent = text;
    button.setAttribute("aria-label", `視点を切り替える（現在：${label}）`);
    button.disabled = !state.ready || state.xr || xrEntering || current?.suspendedXR;
  }
}
for (const id of ["avatar-view", "mobile-avatar-view"]) $(`#${id}`).onclick = () => {
  if (!state.ready || state.xr || xrEntering || creative.getState().suspendedXR || document.querySelector("dialog[open]")) return;
  if (adaptiveUi.getState().mobile) { mobileAvatarControls = true; adaptiveUi.close(); }
  if (creative.getState().mode !== "creative") {
    $("#control-mode").value = "creative";
    $("#control-mode").dispatchEvent(new Event("change"));
  }
  creative.cycleView(); renderer.domElement.focus({ preventScroll: true }); syncAvatarViewButtons();
};
const exitHold = createExitHold();
let vrFieldPanel = null;
const vrReturnButton = {
  update: (next = {}) => vrFieldPanel?.update({ ...next,
    ...(Object.hasOwn(next, "hovered") ? { hovered: next.hovered ? "return" : null } : {}) }),
  setVisible: (value) => vrFieldPanel?.update({ xr: value, interactive: false }),
  getState: () => vrFieldPanel.getReturnState(),
};
let xrExitPending = false, xrEntering = false, hasVRResume = false;
let lastXRView = null, pendingXRView = null;
let panel;
let simulationSeconds = 0;
const avatarEditor = createAvatarEditor(THREE, { renderer, client: schoolClient, onBeforeOpen: () => {
  if (state.xr || xrEntering) return false;
  setFree(false); creative.clearInput({ release: true });
  return true;
} });
const schoolChat = createSchoolChat({ client: schoolClient, canvas: renderer.domElement,
  canOpen: () => !document.hidden && !workshop.isPicking() && !adaptiveUi.getState().open &&
    !document.querySelector("dialog[open]"),
  onOpen: () => setFree(false),
});
function syncChatAvailability() {
  schoolChat.setAvailable(activityAllowed && !state.xr && !xrEntering);
}
schoolUI = createSchoolUI({ client: schoolClient, button: $("#school-button"),
  getViewPosition: userPosition, getStation: () => stationPosition,
  onEditAvatar: () => { schoolUI.close(); $("#school-button").focus({ preventScroll: true }); avatarEditor.open(); },
  onLocateObject: id => workshop.locateObject(id),
  onBeforeOpen: () => {
    if (state.xr || xrEntering) return false;
    setFree(false); creative.clearInput({ release: true }); return true;
  } });
const radar=createWorldRadar({parent:viewport,onOpenWorks:()=>{setFree(false);creative.clearInput({release:true});workshop.open();},
  onFocusWorld:()=>renderer.domElement.focus({preventScroll:true})});
let timeOfDay="day";
function setTimeOfDay(value) {
  timeOfDay=value==="evening"?"evening":"day";
  const evening=timeOfDay==="evening";
  eveningUniform.value=evening?1:0;
  citySky.set(evening);
  $("#time-of-day").value=timeOfDay;
  try{localStorage.setItem("okazaki-time-of-day",timeOfDay);}catch{}
}
try{setTimeOfDay(localStorage.getItem("okazaki-time-of-day"));}catch{setTimeOfDay("day");}
$("#time-of-day").onchange=event=>setTimeOfDay(event.target.value);
fetch("/field/scenery.json").then(response=>{if(!response.ok)throw Error("scenery unavailable");return response.json();}).then(data=>{
  streetScenery.setData(data);
  ambientTraffic.setData(data.motion);
  const label=document.createElement("label");label.textContent="目印へワープ（地図上の位置の上空）";
  const select=document.createElement("select");select.id="landmark-select";select.setAttribute("aria-label","移動する目印");
  for(const item of data.landmarks)select.append(new Option(item.name,item.name));
  const button=document.createElement("button");button.id="landmark-go";button.textContent="この目印を見に行く";
  button.onclick=()=>{if(!activityAllowed||state.xr||xrEntering)return;const item=data.landmarks.find(p=>p.name===select.value);if(item)visitRegionPoint(item.x,item.z);};
  label.append(select);$("#panel-region").append(label,button);
}).catch(()=>{ /* Optional scenery stays absent; original city remains available. */ });
fetch('/field/vector-streets.json').then(response=>{if(!response.ok)throw Error('streets unavailable');return response.json();}).then(data=>vectorStreets.setManifest(data)).catch(()=>{});
const presence = createSchoolPresence(THREE, { scene, client: schoolClient });
const vrWorkshop = createVRWorkshop(THREE, { camera, workshop, client: schoolClient,
  embedded: true,
  onShadowChange: () => { renderer.shadowMap.needsUpdate = true; } });
function playerYaw() {
  const view = creative.getState();
  return !state.xr && view.mode === "creative" ? view.yaw :
    new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()), "YXZ").y;
}
function punch(inXR, targetId) {
  if (!activityAllowed || state.xr !== inXR || xrEntering || xrExitPending || pendingXRView || document.hidden ||
      document.querySelector("dialog[open]") || workshop.isPicking()) return false;
  if (inXR ? vrGuideOpen || vrWorkshop.getState().picking : adaptiveUi.getState().open) return false;
  return schoolClient.punch(targetId);
}
avatarPunchButton.onclick = mobilePunchButton.onclick = () => punch(false);
window.addEventListener("keydown", (event) => {
  if (event.code !== "KeyJ" || event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
      event.target?.closest?.("input,textarea,select,[contenteditable]:not([contenteditable=false])")) return;
  if (punch(false)) event.preventDefault();
});
function hidePunchFeedback() {
  clearTimeout(punchFeedbackTimer);
  punchFeedbackTimer = null;
  avatarPunchFeedback.hidden = true;
  avatarPunchFeedback.textContent = "";
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  ownAvatar.clearPunches(); presence.clearPunches(); hidePunchFeedback();
});
schoolClient.subscribePunch(({ actorId, targetId }) => {
  if (!activityAllowed || document.hidden) return;
  const time = performance.now() / 1000;
  const ownAction = actorId === schoolState.user?.id, ownHit = targetId === schoolState.user?.id;
  if (ownAction) ownAvatar.startPunch(time);
  if (ownHit) ownAvatar.startHit(time);
  presence.playPunch(actorId, targetId, time);
  if (!ownAction && !ownHit) return;
  const canHear = state.xr ? renderer.xr.getSession()?.visibilityState === "visible" &&
    !xrExitPending && !pendingXRView : document.hasFocus() && !xrEntering;
  if (canHear) movementAudio.playPunch(Boolean(targetId));
  if (state.xr) return;
  clearTimeout(punchFeedbackTimer);
  avatarPunchFeedback.hidden = false;
  avatarPunchFeedback.textContent = ownHit ? "パンチが当たりました" : targetId ? "ヒット！" : "パンチ";
  punchFeedbackTimer = setTimeout(hidePunchFeedback, 850);
});
let lastSchoolSnapshot = 0, restoredWorld = null;
let followingAccountPose = false, followingXRHead = null;
const followingHeadOrientation = new THREE.Quaternion(), currentHeadOrientation = new THREE.Quaternion();
function takeMovementControl() {
  followingAccountPose = false;
  followingXRHead = null;
}
function followAccountPose(member) {
  if (!state.ready || !Array.isArray(member?.position) || member.position.length !== 3 ||
      !member.position.every(Number.isFinite) || !Number.isFinite(member.yaw)) return;
  followingAccountPose = true;
  if (state.xr || xrEntering) {
    pendingXRView = { position: [...member.position], quaternion: new THREE.Quaternion()
      .setFromEuler(new THREE.Euler(0, member.yaw, 0, "YXZ")).toArray() };
    return;
  }
  if (creative.getState().mode === "creative") {
    creative.followAccountPose(member);
  } else {
    // Drain the previous local orbit gesture before adopting the shared position.
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    const rotation = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
    rotation.y = member.yaw;
    const distance = camera.position.distanceTo(controls.target);
    camera.position.fromArray(member.position);
    controls.target.set(0, 0, -distance).applyEuler(rotation).add(camera.position);
    controls.update();
    controls.enableDamping = damping;
    camera.updateMatrixWorld(true);
  }
}
function syncActivityGate() {
  const previous = activityAllowed;
  activityAllowed = activityGate.update(schoolState,state.ready);
  syncChatAvailability();
  if (!activityAllowed) { controls.enabled = false; ownAvatar.group.visible = false; }
  else if (!previous) {
    controls.enabled = creative.getState().mode === "drone" && !state.xr;
    setFree(false); void checkVR();
  }
}
function adoptSchoolPose() {
  if (!state.ready || !schoolState.world || schoolState.connection !== "connected" ||
      schoolState.snapshotSeq === lastSchoolSnapshot) return;
  lastSchoolSnapshot = schoolState.snapshotSeq;
  const member = schoolState.participants.find((p) => p.id === schoolState.user?.id);
  if (!Array.isArray(member?.position) || !member.position.every(Number.isFinite) || !Number.isFinite(member.yaw)) return;
  const view = { position: [...member.position], quaternion: new THREE.Quaternion()
    .setFromEuler(new THREE.Euler(0, member.yaw, 0, "YXZ")).toArray() };
  setFree(false); vrWorkshop.cancelPicking();
  updateLabels("school");
  if (state.xr || xrEntering) pendingXRView = view;
  // restoreDesktopView already adopts the eye pose once. Re-adopting its rear
  // camera would move the player backwards by the third-person offset.
  if (!state.xr) restoreDesktopView(view);
  restoredWorld = schoolState.world.id;
  followingAccountPose = Boolean(schoolState.selfConnectionId && member.connectionCount > 1);
  followingXRHead = null;
}
schoolClient.subscribe((next, event, participantId, followPose) => {
  const previous = schoolState;
  schoolState = next;
  if (event === "pose") {
    if (followPose) followAccountPose(next.participants.find(p => p.id === participantId));
    return;
  }
  if (event === "participants" && followingAccountPose &&
      next.participants.find(p => p.id === next.user?.id)?.connectionCount === 1) takeMovementControl();
  if (previous.connection === "connected" && (next.connection !== "connected" ||
      previous.world?.id !== next.world?.id || previous.restoreCommit !== next.restoreCommit)) {
    ownAvatar.clearPunches(); movementAudio.stopPunch(); hidePunchFeedback();
  }
  stationLandmark.setWorks(next.objects);
  $("#open-workshop").textContent = next.user && next.world ? "自分のSTL作品" : "STL作品（ログイン）";
  if (ownIdentity !== (next.user?.id ?? null)) {
    ownIdentity = next.user?.id ?? null; ownAvatar.setIdentity(ownIdentity); setFree(false);
  }
  if (next.user?.color && ownColor !== next.user.color) { ownColor = next.user.color; ownAvatar.setColor(ownColor); }
  ownAvatar.setDesign(next.user?.design);
  ownAvatarLabel.setName(next.user?.name);
  ownAvatarLabel.setHairStyle(next.user?.design?.hairStyle);
  if (!next.user) { ownColor = null; ownAvatar.setColor(0x367fab); heldSTL.clear(); }
  if (!next.world || next.connection !== "connected") { vrWorkshop.cancelPicking(); restoredWorld = null; }
  adoptSchoolPose();
  syncActivityGate();
});
schoolClient.init().catch(() => { /* Keep the gate closed; account UI offers retry. */ });
function resize() {
  const w = viewport.clientWidth,
    h = viewport.clientHeight;
  if (renderer.xr.isPresenting) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();
function fail(error) {
  state.error = error.message;
  activityGate.setError(error.message);
  $("#loading").hidden = false;
  $("#loading h2").textContent = "街を読み込めませんでした";
  $("#load-message").textContent = error.message;
  $("#retry").hidden = false;
  $("#loading .loader").style.display = "none";
  $("#status").textContent = "読み込みエラー";
  console.error(error);
}
$("#retry").onclick = () => location.reload();
async function fetchChecked(url, type) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45000), ...(type==='json'?{cache:'no-cache'}:{}) });
  if (!response.ok)
    throw new Error(
      `モデルの取得に失敗しました（${response.status}）。再読み込みをお試しください。`,
    );
  return type === "json" ? response.json() : response.arrayBuffer();
}
async function loadCity() {
  try { fieldManifest=await fetchChecked('/field/manifest.json','json'); }
  catch { fieldStyle='photo';fieldUniform.value=0;$('#field-style-note').textContent='ゲーム風の地図を取得できませんでした。写真表示で利用できます。'; }
  $('#field-style').value=fieldStyle;
  const manifest = await fetchChecked("/city/manifest.json", "json");
  stationPosition = manifest.station;
  vectorStreets.setDistrictCenter(stationPosition);
  // Detail assets are optional: the original published atlas remains a fallback.
  try { detail = await fetchChecked("/city/detail.json", "json"); } catch { detail = null; }
  for (const [i, p] of manifest.parts.entries()) {
    $("#load-message").textContent =
      `街のデータを読み込み中 ${i + 1} / ${manifest.parts.length}`;
    const data = await fetchChecked("/city/" + p.file, "buffer"),
      n = p.vertices;
    if (data.byteLength !== n * 32 + p.indices * 4)
      throw new Error(
        "モデルデータのサイズが一致しません。再読み込みしてください。",
      );
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(data, 0, n * 3), 3),
    );
    geometry.setAttribute(
      "normal",
      new THREE.BufferAttribute(new Float32Array(data, n * 12, n * 3), 3),
    );
    geometry.setAttribute(
      "uv",
      new THREE.BufferAttribute(new Float32Array(data, n * 24, n * 2), 2),
    );
    geometry.setIndex(
      new THREE.BufferAttribute(new Uint32Array(data, n * 32, p.indices), 1),
    );
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    let map = null;
    if (p.texture) {
      const isTerrain = p.texture === "Texture-001.png";
      const preferred = isTerrain ? terrainVariant(quality.id) : p.texture;
      try { map = await loadTexture(preferred); }
      catch {
        if(isTerrain&&fieldStyle==='game'){
          fieldStyle='photo';fieldUniform.value=0;$('#field-style').value='photo';
          $('#field-style-note').textContent='ゲーム風の地面を取得できなかったため写真表示に切り替えました。選び直すと再試行できます。';
        }
        map = await loadTexture(p.texture);
        $("#quality-note").textContent = "高解像度写真を取得できなかったため、元の写真で表示しています。";
      }
      if (isTerrain) terrainFile = [...textures.entries()].find(([, t]) => t === map)[0];
    }
    const color = map
      ? new THREE.Color(1, 1, 1)
      : new THREE.Color(...p.color).multiplyScalar(0.84);
    const gameBuilding = isCoreBuildingPart(p);
    if(gameBuilding)await decorateBuilding(geometry);
    const materialOptions={color,map,roughness:1,metalness:0};
    const mesh = new THREE.Mesh(
      geometry,
      gameBuilding?createFieldBuildingMaterial(THREE,fieldUniform,{...materialOptions,eveningUniform,
        citySurfaceUniforms:citySurfaceMap.uniforms,facadeUniforms:facadeAtlas.uniforms}):new THREE.MeshStandardMaterial(materialOptions),
    );
    mesh.name = p.name;
    mesh.castShadow = p.texture !== "Texture-001.png";
    mesh.receiveShadow = true;
    if (p.texture === "Texture-001.png") { terrainMesh = mesh; regionStreamer.setCoreTerrain(geometry);applyCityGroundMaterial(mesh.material,citySurfaceMap.uniforms,fieldUniform); }
    // Real geometry edges improve readability without inventing facade detail.
    if (!p.texture && p.vertices > 30000) {
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 35),
        new THREE.LineBasicMaterial({ color: 0x4d6574, transparent: true,
          opacity: 0.18, depthWrite: false }));
      edges.name = "building-outline";
      edges.visible = quality.id !== "performance";
      mesh.add(edges);
    }
    city.add(mesh);
  }
  applyRenderQuality();
  cityLight.invalidate();
  placementEnvironment = { terrain: createSurfaceIndex(terrainMesh.geometry.attributes.position.array,
      terrainMesh.geometry.index?.array),
    obstacles: city.children.filter((mesh) => mesh !== terrainMesh).map((mesh) =>
      createSurfaceIndex(mesh.geometry.attributes.position.array, mesh.geometry.index?.array)),
    bounds: coreBounds(), terrainMeshes: [terrainMesh] };
  $("#open-workshop").disabled = false;
  state.ready = true;
  $('#field-style').disabled=false;
  $("#quality-select").disabled = false;
  state.triangles = manifest.triangles;
  state.parts = city.children.length;
  $("#loading").hidden = true;
  document
    .querySelectorAll("[data-view]:not([data-region-view]),#home,#free-move,#mobile-flight")
    .forEach((b) => (b.disabled = false));
  goTo("overview", { preset: false });
  $("#control-mode").disabled = false;
  // Quest starts in Mode 2 even with an old creative preference or a narrow
  // browser panel. Device defaults never overwrite the remembered PC choice.
  $("#control-mode").value = readControlMode(preferenceStorage, { quest: questBrowser, mobile: adaptiveUi.getState().mobile });
  $("#control-mode").dispatchEvent(new Event("change"));
  adoptSchoolPose();
  syncActivityGate();
  if (initialPCMovement({ ready: state.ready, mobile: adaptiveUi.getState().mobile,
    quest: questBrowser,
    hidden: document.hidden, interrupted: initialMovementInterrupted,
    dialogOpen: Boolean(document.querySelector("dialog[open]")), xr: state.xr,
    xrEntering, restoredWorld })) {
    // This only enables input. Never request pointer lock, replay held keys,
    // or teleport the initial view (including a remembered drone preference).
    setFree(true, { preserveView: true });
  }
  addStationLabel(manifest.station);
  void stationLandmark.update(stationPosition, fieldStyle === "game");
  await checkVR();
  loadRegion().catch((error) => {
    state.regionError = error.message;
    $("#region-summary").textContent = "広域データを取得できません。駅周辺は引き続き利用できます。";
  });
}
function userPosition() {
  if (!state.xr && creative?.getState().mode === "creative") return new THREE.Vector3().fromArray(creative.getState().eye);
  return camera.getWorldPosition(new THREE.Vector3());
}
function coreBounds() {
  const b = terrainMesh?.geometry.boundingBox;
  return b ? [b.min.x, b.min.z, b.max.x, b.max.z] : [-320, -381, 315, 372];
}
function constrainPosition(position) {
  if (!regionManifest) return clampPosition(position);
  const p = clampToRegion(position, regionManifest.bounds, 1200);
  position.set(p.x, p.y, p.z);
  return position;
}
async function loadRegion() {
  const [buildings, terrain] = await Promise.all([
    fetchChecked("/region/buildings.json", "json"),
    fetchChecked("/region/terrain.json", "json"),
  ]);
  if (!Array.isArray(buildings.tiles) || !buildings.tiles.length ||
      !Array.isArray(terrain.tiles) || !terrain.tiles.length ||
      !Array.isArray(buildings.bounds) || buildings.bounds.length !== 4 ||
      !buildings.bounds.every(Number.isFinite)) throw new Error("広域データの形式が不正です");
  regionManifest = { bounds: buildings.bounds, buildings: buildings.tiles,
    terrain: terrain.tiles, tiles: [...buildings.tiles, ...terrain.tiles],
    source: buildings.source, year: buildings.year,
    geographicBounds: buildings.geographicBounds,
    totalTriangles: buildings.totalTriangles };
  regionStreamer.setManifest(fieldRegionManifest());
  castleSiteReady = buildings.tiles.some(matchesCastleTile);
  higashiSiteReady = supportsHigashiReplacement(buildings.tiles);
  okashoSiteReady = supportsOkashoReplacement(buildings.tiles);
  parkSiteReady = supportsParkReplacement(buildings.tiles);
  state.regionReady = true;
  state.regionError = null;
  document.querySelectorAll("[data-region-view]").forEach(button => (button.disabled = false));
  const width = (buildings.bounds[2] - buildings.bounds[0]) / 1000,
    height = (buildings.bounds[3] - buildings.bounds[1]) / 1000;
  $("#region-summary").textContent = `モデル収録範囲 約${width.toFixed(1)} × ${height.toFixed(1)} km · ${buildings.tiles.length}建物区画`;
  const selector = $("#region-cell");
  selector.replaceChildren(new Option("移動先の区画を選択…", ""));
  const nearby = document.createElement("optgroup");
  nearby.label = "岡崎駅周辺の2 km四方";
  const corner = stationDistrictHalfWidth * 0.75;
  for (const [id, name, east, south] of [
    ["nw", "北西の街区", -corner, -corner], ["ne", "北東の街区", corner, -corner],
    ["sw", "南西の街区", -corner, corner], ["se", "南東の街区", corner, corner],
  ]) {
    const option = new Option(name, "district-" + id);
    option.dataset.east = east;
    option.dataset.south = south;
    nearby.append(option);
  }
  const citywide = document.createElement("optgroup");
  citywide.label = "岡崎の広域区画";
  selector.append(nearby, citywide);
  const tiles = [...buildings.tiles].sort((a, b) => a.bounds[1] - b.bounds[1] || a.bounds[0] - b.bounds[0]);
  for (const tile of tiles) {
    const x = (tile.bounds[0] + tile.bounds[2]) / 2, z = (tile.bounds[1] + tile.bounds[3]) / 2;
    const dx = x - 95.92456, dz = z - 49.00273;
    citywide.append(new Option(`駅から ${dx >= 0 ? "東" : "西"}${(Math.abs(dx) / 1000).toFixed(1)}km / ${dz >= 0 ? "南" : "北"}${(Math.abs(dz) / 1000).toFixed(1)}km · ${tile.id}`, tile.id));
  }
  selector.disabled = false;
  $("#region-go").disabled = false;
  applyRegionViewRange();
  regionStreamer.update(userPosition(), quality.id, performance.now());
  drawDesktopRegionMap();
  if (panel) drawPanel();
}
function applyRegionViewRange() {
  if (!regionManifest) return;
  const radius = regionProfiles[quality.id].radius;
  camera.far = radius + 1200;
  camera.updateProjectionMatrix();
  controls.maxDistance = radius + 500;
}
function drawDesktopRegionMap() {
  if (!regionManifest) return;
  const canvas = $("#region-map");
  drawRegionMap(canvas.getContext("2d"), { x: 0, y: 0, w: canvas.width, h: canvas.height },
    regionManifest, userPosition(), stationPosition);
}
let locateStreamTarget = null;
const gatherNotice = document.createElement("div");
gatherNotice.id = "gather-notice";
gatherNotice.setAttribute("role", "status");
gatherNotice.hidden = true;
viewport.append(gatherNotice);
let gatherTimer, gatherHint = "";
function notifyGather(text, hint) {
  if (!activityAllowed) return;
  clearTimeout(gatherTimer);
  gatherHint = hint;
  gatherNotice.textContent = text;
  gatherNotice.hidden = state.xr;
  gatherTimer = setTimeout(() => { gatherHint = ""; gatherNotice.hidden = true; }, 4500);
}
async function gatherAtWork(item, slot, count, stillValid) {
  const xr = state.xr;
  const available = () => stillValid() && !document.hidden && state.xr === xr && !xrEntering && !xrExitPending &&
    (!xr || (renderer.xr.getSession()?.visibilityState === "visible" && !pendingXRView));
  if (!available() || !activityAllowed || !state.ready || !item.bounds) return false;
  const target = new THREE.Vector3(...item.position);
  locateStreamTarget = target;
  const title = item.title || item.name;
  setFree(false);
  vrWorkshop.cancelPicking();
  workshop.interruptPicking();
  notifyGather(`先生の呼び出し · 「${title}」へ移動します`, "先生の呼び出し");
  const deadline = performance.now() + 12000;
  try {
    // Allow time for the notice and stream the destination before moving.
    regionStreamer.update(target, quality.id, performance.now() + 500);
    await new Promise(resolve => setTimeout(resolve, 1000));
    while (performance.now() < deadline && locateStreamTarget === target && available() && activityAllowed) {
      const occupied = schoolState.objects.map(work => work.bounds);
      const landing = findGatherLanding(item.bounds, slot, count, regionalPlacementEnvironment, occupied, terrainOnlySample);
      if (landing) {
        const [x, floor, z] = landing.feet;
        const eye = new THREE.Vector3(x, floor + 1.675, z);
        const center = new THREE.Vector3(...landing.center);
        setFree(false);
        vrWorkshop.cancelPicking();
        workshop.interruptPicking();
        adaptiveUi.close();
        if (xr) {
          teleport(eye, center);
          rig.position.y = floor;
          rig.updateMatrixWorld(true);
          Object.assign(xrGround, { mode: "walk", floor, waitingForNeutral: true });
          syncButtons(renderer.xr.getSession());
          vrFieldPanel.setExpanded(false);
        } else {
          setDesktopView(eye, center, { maxPolarAngle: Math.PI, firstPerson: true });
        }
        updateLabels("region");
        notifyGather(`「${title}」の前に集合しました`, "集合 · 右スティックで移動");
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 350));
    }
    if (locateStreamTarget === target && activityAllowed) notifyGather("集合できませんでした。先生にもう一度呼び出してもらってください。", "集合できません");
    return false;
  } finally {
    if (locateStreamTarget === target) locateStreamTarget = null;
  }
}
function occupiedCreationBoxes() {
  return schoolState.objects.filter(o => o.bounds).map(({ bounds }) => new THREE.Box3(
    new THREE.Vector3().fromArray(bounds.min), new THREE.Vector3().fromArray(bounds.max)));
}
async function locateWorkshopObject(item, stillValid = () => true) {
  if (state.xr || xrEntering || !schoolClient.getState().user) return false;
  const target = new THREE.Vector3(...item.position);
  const mesh = workshop.group.children.find(entry => entry.userData.creationId === item.id && !entry.userData.isDraft);
  if (!mesh) return false;
  const box = new THREE.Box3().setFromObject(mesh);
  box.getCenter(target);
  resetFlight(flight); touchControls.releaseAll(); setFree(false);
  creative.clearInput({release:true}); locateStreamTarget=target;
  const departure=userPosition().clone();
  try {
    const deadline=performance.now()+15000;
    do {
      if(locateStreamTarget!==target || !stillValid() || state.xr || xrEntering || document.hidden || state.free || userPosition().distanceTo(departure)>.01) return false;
      const occupied=occupiedCreationBoxes();
      const feet=findWorkLanding(box,userPosition(),regionalPlacementEnvironment,occupied);
      if(feet) {
        // Ground-relative eye position avoids falling from an overhead camera.
        const position=new THREE.Vector3(feet[0],feet[1]+1.675,feet[2]);
        state.current="region";setDesktopView(position,target,{maxPolarAngle:Math.PI,firstPerson:true});
        updateLabels("region");
        adaptiveUi.close();drawDesktopRegionMap();drawPanel();return true;
      }
      regionStreamer.update(target,quality.id,performance.now()+500);
      await new Promise(resolve=>setTimeout(resolve,300));
    } while(performance.now()<deadline);
    return false;
  } finally { if (locateStreamTarget===target) locateStreamTarget=null; }
}
function visitRegionPoint(x, z, { district = false } = {}) {
  if (!regionManifest || !Number.isFinite(x) || !Number.isFinite(z)) return;
  let height = 0;
  const containing = regionManifest.buildings.filter((tile) => x >= tile.bounds[0] && x <= tile.bounds[2] && z >= tile.bounds[1] && z <= tile.bounds[3]);
  for (const tile of containing) height = Math.max(height, tile.heightRange?.[1] ?? 0);
  // Start above the local roofs, not at an assumed flat ground elevation.
  // A map point with no building-height sample may be a mountain, so use a
  // conservative aerial start while live DEM is loading instead of starting
  // underground. Building districts keep their lower, roof-relative viewpoint.
  const aerialHeight = containing.length ? Math.max(150, height + 100) : 850;
  const position = constrainPosition(new THREE.Vector3(x, Math.min(1100, aerialHeight), z));
  const target = new THREE.Vector3(position.x, Math.max(10, position.y - 100), position.z - 250);
  if (district) {
    target.x = x + (stationPosition[0] - x) * 0.28;
    target.z = z + (stationPosition[2] - z) * 0.28;
  }
  resetFlight(flight);
  touchControls.releaseAll();
  setFree(false);
  state.current = "region";
  if (state.xr) teleport(position, target);
  else {
    setDesktopView(position, target, { preset: district });
  }
  updateLabels("region");
  adaptiveUi.close();
  regionStreamer.update(userPosition(), quality.id, performance.now() + 500);
  drawDesktopRegionMap();
  drawPanel();
}
$("#region-map").addEventListener("click", (event) => {
  if (!regionManifest) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const p = mapToWorld((event.clientX - rect.left) / rect.width,
    (event.clientY - rect.top) / rect.height, regionManifest.bounds);
  visitRegionPoint(p.x, p.z);
});
$("#region-go").onclick = () => {
  const option = $("#region-cell").selectedOptions[0];
  if (stationPosition && option?.dataset.east !== undefined) {
    visitRegionPoint(stationPosition[0] + Number(option.dataset.east),
      stationPosition[2] + Number(option.dataset.south), {district: true});
    return;
  }
  const tile = regionManifest?.buildings.find((entry) => entry.id === option?.value);
  if (tile) visitRegionPoint((tile.bounds[0] + tile.bounds[2]) / 2, (tile.bounds[1] + tile.bounds[3]) / 2);
};
function terrainVariant(id,style=fieldStyle) {
  if(style==='game'&&fieldManifest)return gameTerrainFile(fieldManifest,id);
  const variant = id === "high" ? "high" : id === "balanced" ? "standard" : null;
  return detail?.profiles?.[variant]?.file ?? "Texture-001.png";
}
async function loadTexture(file) {
  if (textures.has(file)) return textures.get(file);
  const t = await new THREE.TextureLoader().loadAsync("/city/" + file);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = Math.min(quality.anisotropy, renderer.capabilities.getMaxAnisotropy());
  textures.set(file, t);
  return t;
}
function applyRenderQuality() {
  // XR framebuffer changes are legal only between sessions, never while worn.
  if (state.xr) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.dpr));
  renderer.xr.setFramebufferScaleFactor(quality.xrScale);
  renderer.xr.setFoveation(quality.foveation);
  const qualityShortcut = $("#quality-shortcut");
  qualityShortcut.textContent = `画質：${quality.label}`;
  qualityShortcut.setAttribute("aria-label", `画質設定を開く（現在：${quality.label}）`);
  for (const t of textures.values()) {
    t.anisotropy = Math.min(quality.anisotropy, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
  }
  for (const mesh of city.children) {
    mesh.material.needsUpdate = true;
    for (const child of mesh.children) {
      if (child.isLineSegments) child.visible = quality.id !== "performance";
    }
  }
  stationSurveyVisual?.setVisible(stationLandmark.getState().visible, quality.id !== "performance");
  applyRegionViewRange();
  resize();
}
$("#quality-select").value = quality.id;
$('#field-style').value=fieldStyle;
$('#field-style').onchange=async event=>{
  if(!state.ready||state.xr||state.qualityLoading)return;
  const previous=fieldStyle,requested=event.target.value;
  state.qualityLoading=true;$('#field-style').disabled=true;$('#enter-vr').disabled=true;
  $('#quality-select').disabled=true;
  setFree(false);
  try {
    if(requested==='game'&&!fieldManifest)fieldManifest=await fetchChecked('/field/manifest.json','json');
    const nextFile=terrainVariant(quality.id,requested),map=await loadTexture(nextFile),oldFile=terrainFile;
    fieldStyle=requested;
    if(fieldStyle==='game')void facadeAtlas.load();
    terrainMesh.material.map=map;terrainMesh.material.needsUpdate=true;terrainFile=nextFile;
    fieldUniform.value=fieldStyle==='game'?1:0;
    if(oldFile!==nextFile){textures.get(oldFile)?.dispose();textures.delete(oldFile);}
    if(regionManifest)regionStreamer.setManifest(fieldRegionManifest());
    try{preferenceStorage?.setItem(FIELD_STYLE_KEY,fieldStyle);}catch{}
    fieldStyleNote.textContent = fieldStyle === 'game' ? gameStyleDescription : photoStyleDescription;
  }catch{
    fieldStyle=previous;event.target.value=previous;
    $('#field-style-note').textContent='表示を切り替えられませんでした。現在の表示で続けられます。';
  }finally{
    void stationLandmark.update(stationPosition, fieldStyle === "game");
    state.qualityLoading=false;$('#field-style').disabled=false;$('#quality-select').disabled=false;await checkVR();
  }
};
function fieldRegionManifest(){
  return {...regionManifest,tiles:regionManifest.tiles.map(tile=>tile.type==='terrain'&&fieldStyle==='game'&&fieldManifest?.region[tile.id]
    ? {...tile,textureWidth:512,textureHeight:512}:tile)};
}
$("#quality-note").textContent = quality.hint;
$("#quality-select").onchange = async (event) => {
  if (state.xr || state.qualityLoading) return;
  const previous = quality;
  quality = qualityProfile(event.target.value);
  state.qualityLoading = true;
  $("#quality-select").disabled = true;
  $('#field-style').disabled=true;
  $("#enter-vr").disabled = true;
  $("#quality-note").textContent = "画質を切り替え中…";
  try {
    if (terrainMesh) {
      const nextFile = terrainVariant(quality.id);
      const map = await loadTexture(nextFile);
      const oldFile = terrainFile;
      terrainMesh.material.map = map;
      terrainMesh.material.needsUpdate = true;
      terrainFile = nextFile;
      // Keep only the active terrain atlas to bound decoded GPU memory.
      if (oldFile !== nextFile) {
        textures.get(oldFile)?.dispose();
        textures.delete(oldFile);
      }
    }
    applyRenderQuality();
    saveQuality(preferenceStorage, quality.id);
    $("#quality-note").textContent = quality.hint;
  } catch {
    quality = previous;
    $("#quality-select").value = previous.id;
    $("#quality-note").textContent = "画質を切り替えられませんでした。現在の設定で続けます。";
  } finally {
    state.qualityLoading = false;
    $("#quality-select").disabled = false;
    $('#field-style').disabled=false;
    if (state.ready) await checkVR();
  }
};
function addStationLabel(position) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#112b3dee";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#b4e9db";
  ctx.fillRect(0, 0, 9, 128);
  ctx.fillStyle = "white";
  ctx.font = "bold 46px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("JR 岡崎駅", 256, 61);
  ctx.font = "23px sans-serif";
  ctx.fillStyle = "#c7dce5";
  ctx.fillText("2020年度モデル", 256, 101);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false }),
  );
  label.position.set(position[0], 44, position[2]);
  const eyePosition = new THREE.Vector3();
  label.onBeforeRender = (_renderer, _scene, viewCamera) => {
    // Keep the marker readable at a distance without covering the station up close.
    const depth = -eyePosition.copy(label.position).applyMatrix4(viewCamera.matrixWorldInverse).z;
    const width = Math.min(55, Math.max(0, depth) * 0.38 / viewCamera.projectionMatrix.elements[5]);
    label.scale.set(width, width / 4, 1);
    label.updateMatrixWorld();
  };
  scene.add(label);
}
function updateLabels(id) {
  const v = viewpoints[id] ?? (id === "region" ? {
    title: "岡崎市の広域を探索", description: "現在地の周辺だけを読み込んで観察",
    question: "市街地と周辺で、建物の集まり方はどう違う？",
    detail: "広域マップで移動して比較しよう。収録範囲は行政界ではなく、2020年度モデルの範囲です。",
  } : id === "school" ? {
    title: "共同教室でまちづくり", description: questBrowser ? "Quest：VRでは右スティックで移動" : "WASDで移動 · 画面クリックで見回す",
    question: "この街にどんな作品を加えたい？",
    detail: "自分のSTLを空いている実地面へ配置しよう。元の街と他の人の作品は変更できません。",
  } : null);
  if (!v) return;
  state.current = id;
  $("#view-title").textContent = v.title;
  $("#view-description").textContent = v.description;
  $("#question").textContent = v.question;
  $("#question-detail").textContent = v.detail;
  document.querySelectorAll("[data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === id);
    b.setAttribute("aria-pressed", String(b.dataset.view === id));
  });
  $("#status").textContent =
    `${state.xr ? "VR" : questBrowser ? "Questの2D画面" : "2D"}で観察中 · ${state.free ? "自由移動" : "地点から見学"}`;
}
function goTo(id, { preset = true } = {}) {
  const v = viewpoints[id];
  if (!v) return;
  if (v.region && !regionManifest) return false;
  vrGuideOpen = false;
  vrFieldPanel?.selectTab("observe");
  resetFlight(flight);
  touchControls.releaseAll();
  adaptiveUi.close();
  setFree(false);
  if (state.xr) {
    const position = new THREE.Vector3(...(v.vrPosition ?? v.position));
    if (id === "overview") position.set(220, 170, 250);
    const target = new THREE.Vector3(...(v.vrTarget ?? v.target));
    teleport(position, target);
  } else {
    setDesktopView(new THREE.Vector3(...v.position), new THREE.Vector3(...v.target),
      { preset, firstPerson: id === "castle-guide" });
  }
  ground = v.ground ?? 16.5;
  updateLabels(id);
  if (v.region) regionStreamer.update(userPosition(), quality.id, performance.now() + 500);
  if (panel) drawPanel();
}
function setDesktopView(position, target, { up = new THREE.Vector3(0, 1, 0), maxPolarAngle = Math.PI * 0.485, firstPerson = false, preset = false, local = true } = {}) {
  if (local) takeMovementControl();
  // Recreate controls to discard stale orbit damping/pan and its cached up axis.
  controls.dispose();
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
  camera.up.copy(up); camera.position.copy(position);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = firstPerson ? .1 : 12; controls.maxDistance = 1100;
  controls.maxPolarAngle = maxPolarAngle;
  camera.position.copy(position); controls.target.copy(target); controls.update();
  camera.updateMatrixWorld(true);
  creative?.syncFromCamera({ firstPerson, preset });
}
function restoreDesktopView(view) {
  const position = new THREE.Vector3().fromArray(view.position);
  const orientation = new THREE.Quaternion().fromArray(view.quaternion);
  const target = position.clone().add(new THREE.Vector3(0, 0, -60).applyQuaternion(orientation));
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation);
  setDesktopView(position, target, { up, maxPolarAngle: Math.PI, local: false });
}
async function returnTo2D() {
  const session = renderer.xr.getSession();
  if (!state.xr || !session || xrExitPending) return;
  lastXRView = resolveXRExitView(pendingXRView, lastXRView, () => captureView(camera));
  xrExitPending = true;
  hideControllerPointers();
  setFree(false);
  keys.clear(); touchControls.releaseAll();
  vrReturnButton.update({ exiting: true });
  try {
    await session.end();
  } catch (error) {
    // A failed shutdown must leave the escape control usable for a retry.
    if (state.xr) {
      xrExitPending = false;
      cancelExitHold(exitHold);
      vrReturnButton.update({ exiting: false, progress: 0 });
      console.warn("XR exit failed", error.name);
    }
  }
}
function teleport(position, target) {
  takeMovementControl();
  Object.assign(xrGround, createXRGroundState());
  const head = camera;
  head.getWorldPosition(temp);
  const local = rig.worldToLocal(temp.clone());
  const q = head.getWorldQuaternion(new THREE.Quaternion());
  const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const currentYaw = Math.atan2(-facing.x, -facing.z);
  const desiredYaw = Math.atan2(position.x - target.x, position.z - target.z);
  rig.rotation.y += desiredYaw - currentYaw;
  const offset = local.applyQuaternion(rig.quaternion);
  rig.position.copy(position).sub(offset);
  rig.updateMatrixWorld(true);
}
function syncMovementHelp() {
  const creativeMode = creative?.getState().mode === "creative";
  $("#creative-help").hidden = !creativeMode;
  $("#move-help").hidden = !state.free || creativeMode;
  $("#free-move-state").textContent = state.free ? "ON" : "OFF";
  $("#movement-controls").dataset.free = String(state.free);
}
function setFree(value, { preserveView = false } = {}) {
  value = Boolean(value);
  if(!value)movementAudio.stop();
  if (value && (!state.ready || !activityAllowed)) value = false;
  if (value && !state.xr && (document.hidden || document.querySelector("dialog[open]"))) value = false;
  if (state.xr && vrWorkshop?.isPicking()) value = false;
  if (xrEntering && !state.xr) value = false;
  if (value) vrGuideOpen = false;
  cancelXRFlightStart(xrFlightStart);
  if (value && !preserveView && !state.xr && creative?.getState().mode !== "creative" &&
      state.current !== "region" && !viewpoints[state.current]?.region && !hasVRResume && !restoredWorld) goTo("east");
  keys.clear();
  creative?.clearInput({ release: !value });
  resetFlight(flight);
  touchControls.releaseAll();
  frameTime = null;
  state.free = value;
  $("#free-move").checked = value;
  syncMovementHelp();
  updateLabels(state.current);
  syncTouchControls();
  if (panel) drawPanel();
}
document
  .querySelectorAll("[data-view]")
  .forEach((b) => (b.onclick = () => goTo(b.dataset.view)));
$("#home").onclick = () => goTo(state.xr ? "east" : "overview");
$("#free-move").onchange = (e) => setFree(e.target.checked);
$("#mobile-flight").onclick = () => {
  if (!state.ready) return;
  adaptiveUi.close(); setFree(!state.free);
  if (state.free && creative.getState().mode === "creative") renderer.domElement.focus({ preventScroll: true });
};
const helpDialog = $("#help-dialog");
$("#help").onclick = () => {
  setFree(false);
  const device = questBrowser ? "quest" : adaptiveUi.getState().mobile ? "touch" : "pc";
  for (const panel of helpDialog.querySelectorAll("[data-help-device]")) {
    panel.open = panel.dataset.helpDevice === device;
  }
  for (const guide of helpDialog.querySelectorAll("[data-help-mode]")) {
    guide.hidden = guide.dataset.helpMode !== creative.getState().mode;
  }
  helpDialog.showModal();
  helpDialog.querySelector(".help-body").scrollTop = 0;
};
$("#close-help").onclick = () => helpDialog.close();
helpDialog.addEventListener("click", event => {
  if (event.target !== helpDialog) return;
  const box = helpDialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) helpDialog.close();
});
$("#fullscreen").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await viewport.requestFullscreen();
      adaptiveUi.close({ restoreFocus: false });
      renderer.domElement.focus({ preventScroll: true });
    }
  } catch {
    $("#status").textContent = "このブラウザーでは全画面表示を利用できません";
  }
};
const desktopDirections = new Set(["KeyW", "KeyA", "KeyS", "KeyD"]);
const droneKeys = new Set([...desktopDirections, "KeyQ", "KeyE", "KeyR", "KeyF"]);
function desktopKeyboardAllowed(event) {
  return state.ready && activityAllowed && !state.xr && !xrEntering && !document.hidden &&
    !creative.getState().suspendedXR && !adaptiveUi.getState().open && !workshop.isPicking() &&
    !document.querySelector("dialog[open]") && !blocksWorldKeyboard(event, document.activeElement);
}
// A fresh direction key takes focus and enables the world before the creative
// key listener runs. Clear pauses without replaying input held through them.
window.addEventListener("keydown", event => {
  if (event.repeat || (!state.free && (event.ctrlKey || event.shiftKey)) ||
      !desktopDirections.has(event.code) || !desktopKeyboardAllowed(event)) return;
  if (document.activeElement !== renderer.domElement) renderer.domElement.focus({ preventScroll: true });
  if (!state.free) setFree(true, { preserveView: true });
  if (creative.getState().mode === "creative") {
    activateCreativeInput();
  }
}, { capture: true });
window.addEventListener("keydown", (e) => {
  if (!desktopKeyboardAllowed(e) || e.repeat) return;
  if (creative.getState().mode === "creative") {
    if (e.code === "Home" &&
        !document.activeElement?.matches("input,textarea,select,button,[contenteditable=true]")) {
      e.preventDefault(); goTo("overview");
    }
    return;
  }
  if (state.free && droneKeys.has(e.code)) {
    e.preventDefault();
    keys.add(e.code);
  } else if (e.code === "Home") {
    e.preventDefault(); goTo("overview");
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  initialMovementInterrupted = true;
  keys.clear();
  resetFlight(flight);
  setFree(false);
  if (state.xr) { cancelExitHold(exitHold); vrReturnButton.update({ progress: 0 }); }
});
document.addEventListener("visibilitychange", () => {
  keys.clear();
  if (document.hidden) {
    initialMovementInterrupted = true; setFree(false);
    if (state.xr) { cancelExitHold(exitHold); vrReturnButton.update({ progress: 0 }); }
  }
});
// All dialogs (including workshop and auth) stop input without restarting it
// when closed. The initial desktop default never overrides an open modal.
new MutationObserver(() => {
  if (document.querySelector("dialog[open]")) {
    initialMovementInterrupted = true; setFree(false);
  }
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
async function checkVR() {
  const button = $("#enter-vr");
  try {
    const supported =
      !!navigator.xr && (await navigator.xr.isSessionSupported("immersive-vr"));
    if (supported) {
      button.disabled = !activityAllowed;
      button.textContent = hasVRResume ? "VRに戻る" : "QuestでVRを見る";
      $("#vr-note").textContent =
        hasVRResume ? "今見ている場所から再開。VRは移動ONで開始。Bで停止できます。" :
          questBrowser ? "Questはモード2・自由移動ONでVR開始。視界いっぱいに見るにはこのボタンでVRへ。Bで停止・再開。安全な場所で使用してください。" :
            "安全なプレイエリアで使用してください。まずは地点ボタンで見学。";
    } else {
      button.textContent = "QuestのブラウザーでVR体験";
      button.disabled = true;
      $("#vr-note").textContent =
        "この端末ではPC用3D表示を利用できます。VRはQuestで同じURLを開いてください。";
    }
  } catch {
    button.textContent = "VRを利用できません";
    $("#vr-note").textContent =
      "ブラウザーの権限設定とHTTPS接続を確認してください。";
  }
}
$("#enter-vr").onclick = async () => {
  try {
    if (!activityAllowed || !state.ready || state.qualityLoading || state.xr || xrEntering) return;
    xrEntering = true;
    syncChatAvailability();
    $("#control-mode").disabled = true;
    setFree(false);
    pendingXRView = resolveXREntryView(creative.getState().mode, hasVRResume,
      restoredWorld || viewpoints[state.current]?.region,
      () => creative.captureForXR(), () => captureView(camera));
    $("#enter-vr").disabled = true;
    const session = await navigator.xr.requestSession("immersive-vr", {
      optionalFeatures: ["local-floor"],
    });
    if (!activityAllowed) { await session.end(); throw new Error("login_required"); }
    await renderer.xr.setSession(session);
  } catch (e) {
    $("#vr-note").textContent =
      "VRを開始できませんでした。権限を確認して、もう一度押してください。";
    $("#enter-vr").disabled = !activityAllowed;
    console.warn("XR request rejected", e.name);
    if (creative.getState().mode === "creative") creative.restoreAfterXR(pendingXRView, { entryFailed: true });
    pendingXRView = null;
  } finally {
    xrEntering = false;
    syncChatAvailability();
    if (!state.xr) $("#control-mode").disabled = false;
  }
};
renderer.xr.addEventListener("sessionstart", () => {
  $('#field-style').disabled=true;
  hideControllerPointers();
  simulationSeconds = 0;
  state.xr = true;
  Object.assign(xrGround, createXRGroundState());
  syncChatAvailability();
  $("#control-mode").disabled = true;
  setFree(false);
  armXRFlightStart(xrFlightStart);
  controllerHud.setXR(true);
  $("#quality-select").disabled = true;
  $("#quality-note").textContent = `${quality.label} · 画質変更は2D画面に戻ってから。`;
  resetFlight(flight);
  previousButtons.clear();
  cancelExitHold(exitHold);
  xrExitPending = false; lastXRView = null;
  vrReturnButton.update({ progress: 0, exiting: false, hovered: false });
  vrReturnButton.setVisible(true);
  const session = renderer.xr.getSession();
  xrTracking.left = xrTracking.right = null;
  xrTracking.leftNeutral = false;
  session.addEventListener("visibilitychange", () => {
    if (session.visibilityState !== "visible") {
      setFree(false); hideControllerPointers(); xrStickGuide.update({ visible: false });
    }
    cancelExitHold(exitHold); vrReturnButton.update({ progress: 0 });
    syncButtons(session);
  });
  session.addEventListener("inputsourceschange", (event) => {
    hideControllerPointers();
    // New or previously unseen sources must not cancel a pending initial start.
    const lostLeft = event.removed?.includes(xrTracking.left);
    const lostRight = event.removed?.includes(xrTracking.right);
    if (lostLeft || lostRight) {
      if (lostLeft) xrTracking.left = null;
      if (lostRight) xrTracking.right = null;
      stopForControllerLoss();
    }
    cancelExitHold(exitHold); vrReturnButton.update({ progress: 0 });
    syncButtons(session);
  });
  controls.enabled = false;
  keys.clear(); touchControls.releaseAll(); adaptiveUi.close();
  camera.position.set(0, 0, 0);
  camera.rotation.set(0, 0, 0);
  rig.position.set(195, 74.4, 105);
  rig.rotation.set(0, 0.95, 0);
  xrMoveYaw = rig.rotation.y;
  vrFieldPanel.setExpanded(true);
  drawPanel();
  updateLabels(pendingXRView ? state.current : "east");
  // Authentication may expire while the browser is completing setSession.
  if (!activityAllowed) session.end().catch(() => {});
});
renderer.xr.addEventListener("sessionend", () => {
  $('#field-style').disabled=false;
  hideControllerPointers();
  const view = resolveXRExitView(pendingXRView, lastXRView, () => captureView(camera));
  state.xr = false;
  Object.assign(xrGround, createXRGroundState());
  xrStickGuide.update({ visible: false });
  xrTracking.left = xrTracking.right = null;
  xrTracking.leftNeutral = false;
  syncChatAvailability();
  hasVRResume = true; xrExitPending = false; pendingXRView = null;
  cancelExitHold(exitHold);
  vrReturnButton.setVisible(false);
  vrReturnButton.update({ progress: 0, exiting: false, hovered: false });
  controllerHud.setXR(false);
  vrWorkshop.cancelPicking();
  vrWorkshop.update({ xr: false });
  $("#quality-select").disabled = false;
  $("#quality-note").textContent = quality.hint;
  controls.enabled = activityAllowed;
  keys.clear();
  previousButtons.clear();
  resetFlight(flight);
  camera.fov = 55;
  camera.zoom = 1;
  setFree(false);
  restoreDesktopView(view);
  creative.restoreAfterXR(view);
  $("#control-mode").disabled = false;
  lastXRView = view;
  updateLabels(state.current);
  $("#status").textContent = "2Dで観察中 · 移動OFF · VRに戻れます";
  $("#vr-note").textContent = "今見ている場所から再開。VRは移動ONで開始。Bで停止できます。";
  resize();
  checkVR();
});

// Controller inputs remain shared with the desktop preview, while VR draws them
// inside the single central field-note texture.
const controllerHud = createControllerHud(THREE, camera, viewport, { spatial: false });
const xrStickGuide = createXRStickGuide(THREE, camera);
const regionMapRect = fieldRegionMapRect;
vrFieldPanel = createVRFieldPanel(THREE, { camera, controllerHud, vrWorkshop,
  getViewState: () => ({ free: state.free, regionReady: Boolean(regionManifest),
    guideNear: activityAllowed && castleGuide.getState().nearby, guideOpen: vrGuideOpen,
    punchEnabled: activityAllowed,
    location: locationHud.getState().text,
    groundMode: xrGround.mode, groundMessage: xrMovementHint() || xrGround.message,
    horizontalSpeed: flight.horizontalSpeed, verticalSpeed: flight.verticalSpeed }),
  drawMap: (context, rect) => {
    if (regionManifest) drawRegionMap(context, rect, regionManifest, userPosition(), stationPosition);
  },
  onClose: () => { vrGuideOpen = false; },
  onAction: (action, { x, y, rect }) => {
    if (action === "return") return returnTo2D();
    if (action === "punch") return punch(true);
    if (action === "free") { setFree(!state.free); return; }
    if (action === "castle-guide-talk") {
      if (!activityAllowed || !castleGuide.getState().nearby) return false;
      setFree(false);
      vrGuideOpen = true;
      return true;
    }
    if (action === "castle-guide-close") {
      vrGuideOpen = false;
      return true;
    }
    if (action === "map" && regionManifest) {
      const point = mapToWorld((x - rect.x) / rect.w, (y - rect.y) / rect.h, regionManifest.bounds);
      visitRegionPoint(point.x, point.z); return;
    }
    goTo(action === "region-east" ? "east" : action);
  },
});
panel = vrFieldPanel.mesh;
function drawPanel() {
  vrFieldPanel?.update({ xr: state.xr, interactive: !xrExitPending && !pendingXRView &&
    renderer.xr.getSession()?.visibilityState === "visible" });
}
for (let i = 0; i < 2; i++) {
  const controller = renderer.xr.getController(i);
  controller.addEventListener("connected", (event) => {
    controller.userData.handedness = event.data.handedness;
    controller.userData.inputSource = event.data;
  });
  controller.addEventListener("disconnected", () => {
    controllerPointers[controller.userData.handedness]?.hide();
    controller.userData.handedness = controller.userData.inputSource = null;
    vrWorkshop.cancelPicking();
  });
  controller.addEventListener("selectstart", () => {
    const session = renderer.xr.getSession(), source = trackedControllerSource(controller, session);
    if (!controllerInteractionActive(session) || !source || !setControllerRay(controller)) return;
    // Never use the previous frame's hover: this is the current physical target ray.
    const hand = source.handedness, hit = vrFieldPanel.hit(controllerRaycaster, { handedness: hand });
    updateControllerPointer(controller, source, hit, performance.now());
    if (hit) {
      if (hit.action) {
        if (vrFieldPanel.getState().tab === "workshop" && !hit.action.startsWith("tab-") &&
            hit.action !== "return" && hit.action !== "close") setFree(false);
        Promise.resolve(vrFieldPanel.activate(hit.action, { x: hit.x, y: hit.y,
          handedness: hand })).then(accepted => {
            if (accepted) acceptedControllerSelection(controller, source, session);
          }).catch(() => {});
      }
      // The visible surface consumes blank/disabled hits as well, preventing
      // a panel click from selecting or placing an object behind the canvas.
      return;
    }
    if (workshop.getState().canEdit) {
      if (vrWorkshop.getState().picking) {
        const hit = workshop.targetOnRay(controllerRaycaster);
        if (workshop.moveSelected(hit.point.toArray(), Boolean(hit.object)).valid) {
          Promise.resolve(vrWorkshop.activate("picked")).then(accepted => {
            if (accepted) acceptedControllerSelection(controller, source, session);
          }).catch(() => {});
        }
        return;
      }
      const objectHit = controllerRaycaster.intersectObjects(workshop.group.children, false)[0];
      if (objectHit?.object.userData.creationId) {
        setFree(false);
        if (workshop.selectObject(objectHit.object.userData.creationId)) acceptedControllerSelection(controller, source, session);
      }
    }
  });
  rig.add(controller);
  controllers.push(controller);
}
function syncButtons(session) {
  previousButtons.clear();
  for (const source of session.inputSources) {
    if (!source.gamepad) continue;
    for (const index of [4, 5]) {
      previousButtons.set(source.handedness + ":" + index,
        !!source.gamepad?.buttons[index]?.pressed);
    }
  }
}
function stopForControllerLoss() {
  const canResume = state.free || xrFlightStart.pending || xrFlightStart.recovery;
  xrTracking.leftNeutral = false;
  setFree(false);
  if (canResume) xrFlightStart.recovery = "center";
}
function xrMovementHint() {
  if (gatherHint && !state.free) return gatherHint;
  if (!xrTracking.right) return "右コントローラーを確認";
  if (vrWorkshop?.isPicking()) return "配置中";
  if (xrFlightStart.recovery === "ready") return "スティックで再開";
  if (xrFlightStart.rightReady) return "右スティックで移動";
  if (xrFlightStart.pending || xrFlightStart.recovery) {
    return xrActionPressed(xrTracking.right.gamepad) || xrActionPressed(xrTracking.left?.gamepad)
      ? "ボタンを離す" : "スティックを離す";
  }
  if (!state.free) return "右スティックを離す";
  if (xrGround.waitingForNeutral) return "着地 · スティックを離す";
  return "";
}
function justPressed(source, index) {
  const key = source.handedness + ":" + index,
    value = !!source.gamepad?.buttons[index]?.pressed,
    last = previousButtons.get(key);
  previousButtons.set(key, value);
  return value && !last;
}
function landInXR(x, z, now) {
  if (now < xrGround.nextLandingCheck) return false;
  xrGround.nextLandingCheck = now + 250;
  const occupied = occupiedCreationBoxes();
  const floor = findXRLanding(x, z, regionalPlacementEnvironment, terrainOnlySample, occupied);
  if (floor === null) {
    showXRGroundMessage(xrGround, "地面を確認できません", now);
    return false;
  }
  xrGround.mode = "walk";
  xrGround.floor = floor;
  xrGround.waitingForNeutral = true;
  xrFlightStart.rightReady = false;
  showXRGroundMessage(xrGround, "着地 · スティックを離す", now);
  return true;
}
function xrMove(dt, now, viewerTransform) {
  const session = renderer.xr.getSession();
  if (!session) return;
  simulationSeconds += dt;
  if (xrGround.message && now >= xrGround.messageUntil) xrGround.message = "";
  if (session.visibilityState !== "visible") {
    xrFlightStart.rightReady = false;
    if (state.free || xrFlightStart.pending || xrFlightStart.recovery) setFree(false);
    xrTracking.leftNeutral = false;
    cancelExitHold(exitHold); vrReturnButton.update({ progress: 0, hovered: false });
    syncButtons(session);
    return;
  }
  if (xrExitPending || pendingXRView) { xrFlightStart.rightReady = false; syncButtons(session); return; }
  const wasFree = state.free;
  const leftSource = [...session.inputSources].find((source) => source.handedness === "left" && source.gamepad);
  const action = updateExitHold(exitHold, { pressed: Boolean(leftSource?.gamepad.buttons[4]?.pressed),
    available: Boolean(leftSource), now });
  vrReturnButton.update({ progress: action.progress });
  if (action.toggleGuide) vrFieldPanel.toggleExpanded();
  if (action.exit) { returnTo2D(); return; }
  if (!activityAllowed) { xrFlightStart.rightReady = false; return; } // Always retain the emergency X-hold exit.
  // Tracking loss stops both hands. The tracked right controller can still
  // explicitly resume movement with B or a new stick gesture.
  const tracked = controllers.map(controller => trackedControllerSource(controller, session))
    .filter(source => source?.gamepad);
  const left = tracked.find(source => source.handedness === "left") ?? null;
  const right = tracked.find(source => source.handedness === "right") ?? null;
  const trackingLost = (xrTracking.left && xrTracking.left !== left) ||
    (xrTracking.right && xrTracking.right !== right);
  const rightAcquired = right && right !== xrTracking.right;
  const leftChanged = left !== xrTracking.left;
  if (leftChanged) xrTracking.leftNeutral = false;
  xrTracking.left = left; xrTracking.right = right;
  const localHead = viewerTransform?.position;
  const poseReady = Boolean(localHead && [localHead.x, localHead.y, localHead.z].every(Number.isFinite));
  let axes = poseReady ? updateXRHeading(viewerTransform) : null;
  if (trackingLost) {
    if (poseReady) stopForControllerLoss();
    else setFree(false);
    syncButtons(session);
    return;
  }
  if (pollXRFlightStart(xrFlightStart, { allowed: activityAllowed, ready: state.ready,
    visible: session.visibilityState === "visible", poseReady, left, right })) {
    setFree(true, { preserveView: true });
  }
  if (!poseReady || !right) {
    xrFlightStart.rightReady = false;
    xrTracking.leftNeutral = false;
    if (state.free || (!poseReady && xrFlightStart.recovery)) setFree(false);
    syncButtons(session);
    resetFlight(flight); return;
  }
  // A held button on a newly tracked controller is not a fresh press.
  if (rightAcquired) { xrFlightStart.rightReady = false; syncButtons(session); }
  if (left && !xrTracking.leftNeutral) xrTracking.leftNeutral = neutralXRGamepad(left.gamepad);
  if (left && xrTracking.leftNeutral && justPressed(left, 5)) goTo("east");
  if (justPressed(right, 5)) setFree(!state.free);
  if (justPressed(right, 4)) {
    const ids = Object.keys(viewpoints);
    goTo(ids[(ids.indexOf(state.current) + 1) % ids.length]);
  }
  const planeStart = pollXRPlaneStart(xrFlightStart, right, (!state.free || xrGround.waitingForNeutral) &&
    state.ready && !vrWorkshop?.isPicking());
  if (planeStart) {
    // Ignore a held descent/turn until that hand is centred. The fresh right
    // command must move horizontally even after landing or switching sights.
    xrTracking.leftNeutral = Boolean(left && neutralXRGamepad(left.gamepad));
    xrGround.waitingForNeutral = false;
    xrGround.message = "";
    if (!state.free) setFree(true, { preserveView: true });
  } else if (pollXRStickRecovery(xrFlightStart, left, right, leftChanged || rightAcquired)) {
    setFree(true, { preserveView: true });
  }
  if (xrGround.waitingForNeutral) {
    if ((!left || xrTracking.leftNeutral) && xrSticksCentered(left, right)) {
      xrGround.waitingForNeutral = false;
      xrGround.message = "";
    }
    resetFlight(flight);
    return;
  }
  if (!state.free || !wasFree) {
    resetFlight(flight);
    return;
  }
  const viewer = rig.localToWorld(new THREE.Vector3(localHead.x, localHead.y, localHead.z));
  const leftStick = xrTracking.leftNeutral ? stickAxes(left.gamepad) : [0, 0];
  const rightStick = stickAxes(right.gamepad);
  if (leftStick.some(Boolean) || rightStick.some(Boolean)) takeMovementControl();
  if (followingAccountPose) { resetFlight(flight); return; }
  if (!(dt > 0)) { resetFlight(flight); return; }
  const movement = updateFlight(flight, {
    left: leftStick, right: rightStick,
  }, dt);
  // Yaw about the viewer, not the origin: room-scale head offsets must not orbit.
  if (movement.yaw) {
    const offset = rig.position.clone().sub(viewer);
    const yaw = movement.yaw * dt;
    rig.rotation.y += yaw;
    xrMoveYaw += yaw; // Preserve stick yaw even when gaze is exactly vertical.
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    rig.position.copy(viewer).add(offset);
    rig.updateMatrixWorld(true);
  }
  // Use this frame's physical centre-eye pose plus the just-applied rig yaw.
  // Looking up/down does not add vertical speed or reduce horizontal speed.
  if (movement.yaw) axes = updateXRHeading(viewerTransform);
  if (xrGround.mode === "walk" && movement.rise > 0) {
    xrGround.mode = "flight";
    xrGround.floor = null;
    showXRGroundMessage(xrGround, "飛行に切り替え", now);
  }
  const walking = xrGround.mode === "walk";
  const pace = walking ? xrWalkSpeed / flightConfig.horizontalMaxSpeed : 1;
  temp.fromArray(axes.forward);
  const side = new THREE.Vector3().fromArray(axes.right);
  const target = viewer.clone()
    .addScaledVector(temp, movement.forward * dt * pace)
    .addScaledVector(side, movement.strafe * dt * pace);
  const rise = walking ? 0 : movement.rise;
  const horizontal = target.x !== viewer.x || target.z !== viewer.z;
  if (!rise && !horizontal) { flight.verticalSpeed = 0; return; }
  const previousHeight = rig.position.y, requestedHeight = previousHeight + rise * dt;
  const { x: requestedX, z: requestedZ } = target;
  target.y = requestedHeight;
  constrainPosition(target);
  // An already out-of-bounds viewer can move toward the play area at the
  // chosen speed but must never snap to the boundary on stick input.
  target.x = THREE.MathUtils.clamp(target.x, Math.min(viewer.x, requestedX), Math.max(viewer.x, requestedX));
  target.z = THREE.MathUtils.clamp(target.z, Math.min(viewer.z, requestedZ), Math.max(viewer.z, requestedZ));
  // The city's flight control bounds include a 20m minimum. A floor-relative
  // Quest rig must be allowed below that altitude, while retaining the ceiling.
  target.y = Math.min(requestedHeight, target.y);
  if (walking) {
    const floor = sampleXRWalkHeight(terrainOnlySample, viewer, target, xrGround.floor);
    if (floor === null) { resetFlight(flight); return; }
    xrGround.floor = target.y = floor;
  } else {
    let floor = sampleXRFootHeight(terrainOnlySample, target.x, target.z);
    if (!rise && horizontal && floor !== null && floor >= previousHeight) {
      const contact = findXRLevelContact(terrainOnlySample, viewer, target, previousHeight, floor);
      if (contact && landInXR(contact.x, contact.z, now)) {
        target.x = contact.x; target.z = contact.z;
        target.y = xrGround.floor;
      } else if (floor > previousHeight) {
        target.x = viewer.x; target.z = viewer.z;
      }
    } else if (horizontal && floor !== null && floor > Math.max(previousHeight, target.y)) {
      // Block an uphill collision without using the solid as a height jump.
      target.x = viewer.x; target.z = viewer.z;
      floor = sampleXRFootHeight(terrainOnlySample, viewer.x, viewer.z);
    }
    if (rise < 0) {
      const roof = floor === null ? null : regionalPlacementEnvironment.sampleBuildingHeight(target.x, target.z);
      if (floor === null) {
        target.y = previousHeight;
        showXRGroundMessage(xrGround, "地面を確認できません", now);
      } else if (roof !== null && roof > floor && roof <= previousHeight && target.y <= roof) {
        target.y = roof;
        showXRGroundMessage(xrGround, "建物を避けて着地", now);
      } else if (target.y <= floor) {
        target.y = Math.min(previousHeight, floor);
        if (previousHeight >= floor) landInXR(target.x, target.z, now);
        else showXRGroundMessage(xrGround, "左スティックで上昇", now);
      }
    } else if (rise > 0) {
      xrGround.nextLandingCheck = 0;
    }
  }
  rig.position.x += target.x - viewer.x;
  rig.position.z += target.z - viewer.z;
  rig.position.y = target.y;
  flight.horizontalSpeed = Math.hypot(target.x - viewer.x, target.z - viewer.z) / dt;
  flight.verticalSpeed = Math.abs(rig.position.y - previousHeight) / dt;
}
function updateXRHeading(viewerTransform) {
  const orientation = viewerTransform.orientation;
  rig.getWorldQuaternion(xrViewOrientation).multiply(xrPhysicalOrientation.set(
    orientation.x, orientation.y, orientation.z, orientation.w));
  const axes = horizontalViewAxes(xrViewOrientation, xrMoveYaw);
  xrMoveYaw = axes.yaw;
  return axes;
}
function desktopMove(dt) {
  if (!activityAllowed) return;
  if (!state.free || document.hidden || xrEntering || document.querySelector("dialog[open]") ||
      workshop.isPicking() || adaptiveUi.getState().open) {
    keys.clear();
    resetFlight(flight);
    return;
  }
  const touchInput = touchControls.getState();
  // A compact layout does not imply a touch-only device. Keep keyboards usable
  // in small desktop windows; an actively held virtual stick takes precedence.
  if (touchInput.enabled && (touchInput.activePointers > 0 || keys.size === 0)) {
    const raw = touchControls.getAxes();
    const movement = updateFlight(flight, {
      left: stickAxes({ axes: raw.left }), right: stickAxes({ axes: raw.right }),
    }, dt);
    const facing = controls.target.clone().sub(camera.position);
    facing.y = 0;
    if (facing.lengthSq() < 0.00001) facing.set(0, 0, -1);
    facing.normalize();
    const side = new THREE.Vector3(-facing.z, 0, facing.x);
    const delta = facing.multiplyScalar(movement.forward * dt).addScaledVector(side, movement.strafe * dt);
    delta.y = movement.rise * dt;
    const before = camera.position.clone();
    camera.position.add(delta);
    if (delta.lengthSq() > 0) constrainPosition(camera.position);
    controls.target.add(camera.position.clone().sub(before));
    if (movement.yaw) {
      const direction = controls.target.clone().sub(camera.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), movement.yaw * dt);
      controls.target.copy(camera.position).add(direction);
    }
    return;
  }
  camera.getWorldDirection(temp);
  temp.y = 0;
  temp.normalize();
  const side = new THREE.Vector3(-temp.z, 0, temp.x);
  const delta = new THREE.Vector3()
    .addScaledVector(
      temp,
      ((keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0)) * dt * 12,
    )
    .addScaledVector(
      side,
      ((keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0)) * dt * 12,
    );
  delta.y = ((keys.has("KeyR") ? 1 : 0) - (keys.has("KeyF") ? 1 : 0)) * dt * 8;
  const before = camera.position.clone();
  camera.position.add(delta);
  if (delta.lengthSq() > 0) constrainPosition(camera.position);
  controls.target.add(camera.position.clone().sub(before));
  const yaw =
    ((keys.has("KeyQ") ? 1 : 0) - (keys.has("KeyE") ? 1 : 0)) * dt * 0.6;
  if (yaw) {
    const d = controls.target
      .clone()
      .sub(camera.position)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    controls.target.copy(camera.position).add(d);
  }
}
renderer.setAnimationLoop((time, frame) => {
  const dt = movementFrameSeconds(frameTime, time);
  let viewerPose = null;
  if (state.ready) {
    syncTouchControls();
    if (state.xr) {
      creative.step(0, { xr: true, enabled: false });
      viewerPose = frame?.getViewerPose(renderer.xr.getReferenceSpace());
      if (pendingXRView) {
        if (viewerPose) {
          alignRigToView(rig, pendingXRView, viewerPose.transform);
          if (followingAccountPose) followingXRHead = viewerPose.transform;
          Object.assign(xrGround, createXRGroundState());
          pendingXRView = null;
          xrMoveYaw = rig.rotation.y;
        }
      }
      if (followingAccountPose && followingXRHead && viewerPose) {
        // A deliberate room-scale step or turn takes control. Ignore stationary tracking jitter.
        const head = viewerPose.transform, previous = followingXRHead;
        const distance = Math.hypot(head.position.x - previous.position.x,
          head.position.y - previous.position.y, head.position.z - previous.position.z);
        const turn = currentHeadOrientation.copy(head.orientation).angleTo(followingHeadOrientation.copy(previous.orientation));
        if (distance > .05 || turn > .08) takeMovementControl();
      }
      xrMove(dt, time, viewerPose?.transform);
    }
    else {
      const touch = touchControls.getState();
      const touchAxes = touch.enabled && touch.activePointers > 0 ? touchControls.getAxes() : null;
      if (followingAccountPose && state.free && (keys.size || creative.getState().pressedKeys.length ||
          touchAxes?.left.some(Boolean) || touchAxes?.right.some(Boolean))) takeMovementControl();
      creative.step(dt, { enabled: activityAllowed && state.free, grounding: activityAllowed, xr: false,
        following: followingAccountPose, touchAxes,
        blocked: !activityAllowed || Boolean(document.querySelector("dialog[open]")) || workshop.isPicking() ||
          adaptiveUi.getState().open });
      if (activityAllowed && creative.getState().mode === "drone") {
        if (!followingAccountPose) desktopMove(dt);
        controls.update();
      }
      const dir = camera.getWorldDirection(new THREE.Vector3());
      $("#north span").style.transform =
        `rotate(${Math.atan2(dir.x, -dir.z)}rad)`;
    }
    frameTime = !state.xr && document.hidden ? null : time;
    hotbar.update(time);
    const observer = userPosition();
    regionStreamer.update(locateStreamTarget ?? observer, quality.id, time);
    castleLandmark.update(observer, castleSiteReady, time);
    higashiLandmark.update(observer, higashiSiteReady && fieldStyle === "game", time);
    higashiTown.update(observer, higashiSiteReady && fieldStyle === "game", time);
    okashoLandmark.update(observer, okashoSiteReady && fieldStyle === "game", time);
    okazakiPark.update(observer, parkSiteReady && fieldStyle === "game", time);
    // In VR the ground clearance applies to the reference-space origin below the viewer's head.
    castleGuide.update(observer, time, Boolean(regionManifest), state.xr ? rig.position.y : observer.y);
    const guideNear = activityAllowed && castleGuide.getState().nearby;
    if (!state.xr || !guideNear) vrGuideOpen = false;
    const canTalk = guideNear && !state.xr && !xrEntering &&
      !adaptiveUi.getState().open && !workshop.isPicking() &&
      !document.querySelector("dialog[open]:not(#castle-guide-dialog)");
    if (guideTalk.hidden === canTalk) guideTalk.hidden = !canTalk;
    if (canTalk) {
      const label = document.pointerLockElement === renderer.domElement ?
        "Enterで岡崎ガイドと話す" : "岡崎ガイドと話す";
      if (guideTalk.textContent !== label) guideTalk.textContent = label;
    }
    stationDistrict.update({station: stationPosition, position: observer,
      camera: state.xr ? renderer.xr.getCamera() : camera, enabled: fieldStyle === "game", quality: quality.id,
      xr: state.xr, time, buildingRevision: regionStreamer.getBuildingRevision()});
    nearField.update({position:userPosition(),quality:quality.id,enabled:fieldStyle==='game'&&!state.qualityLoading,
      manifest:fieldManifest,core:terrainMesh,terrain:regionStreamer.getGroundMeshes(),time});
    const sceneryGeometryVersion=`${terrainMesh?.geometry.id}:${regionStreamer.getMeshes().map(m=>m.geometry.id).join(',')}`;
    vectorStreets.update({position:observer,quality:quality.id,enabled:fieldStyle==='game'&&!state.qualityLoading,terrain:[terrainMesh,...regionStreamer.getGroundMeshes()].filter(Boolean),terrainVersion:`${terrainMesh?.geometry.id}:${regionStreamer.getGroundMeshes().map(m=>m.geometry.id).join(',')}`,xr:state.xr});
    const editingWorld=adaptiveUi.getState().open||Boolean(document.querySelector('dialog[open]'));
    facadeAtlas.setLightweight(state.xr || quality.id === 'performance');
    facadeAtlas.uniforms.fieldSky.value = scene.background?.isTexture ? scene.background : null;
    const sceneryEnabled = fieldStyle === "game" && !state.qualityLoading;
    const aroundDistrict = stationPosition && Math.max(Math.abs(observer.x - stationPosition[0]),
      Math.abs(observer.z - stationPosition[2])) <= stationDistrictHalfWidth + 420;
    streetKit.update(sceneryEnabled && quality.id !== "performance" && aroundDistrict && !document.hidden, time);
    streetScenery.update({position:observer,quality:quality.id,enabled:sceneryEnabled,time,objects:schoolState.objects,timeOfDay,
      terrainVersion:sceneryGeometryVersion,paused:editingWorld||document.hidden,xr:state.xr});
    ambientTraffic.update({position:observer,quality:quality.id,active:activityAllowed&&ambientMotion&&sceneryEnabled&&!document.hidden&&!editingWorld,time,objects:schoolState.objects,
      terrainVersion:sceneryGeometryVersion,xr:state.xr});
    const soundMovement = creative.getState();
    const onFootOrWings = !state.xr && soundMovement.mode === "creative";
    const walkingXR = state.xr && xrGround.mode === "walk";
    const xrGait = flight.horizontalSpeed > 0 ? "walk" : "idle";
    movementAudio.update({
      time,
      position: onFootOrWings ? soundMovement.eye : userPosition().toArray(),
      active: activityAllowed && state.free && !state.qualityLoading && !document.hidden &&
        !editingWorld && !pendingXRView && (!state.xr || renderer.xr.getSession()?.visibilityState === "visible"),
      grounded: walkingXR || (onFootOrWings && soundMovement.grounded),
      gait: walkingXR ? xrGait : soundMovement.animation,
      flying: state.xr ? !walkingXR : soundMovement.mode === "drone" || soundMovement.flying,
      boosting: soundMovement.animation === "boost",
    });
    workshop.updateView(time);
    exhibitLabels.update({objects:schoolState.objects,position:userPosition(),time,enabled:activityAllowed,
      camera:state.xr?null:camera,viewCamera:camera,viewportHeight:viewport.clientHeight,maxPixels:Math.min(300,viewport.clientWidth*.65)});
    radar.update({position:userPosition(),yaw:creative.getState().mode==="creative"?creative.getState().yaw:
      new THREE.Euler().setFromQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()),"YXZ").y,
      objects:schoolState.objects,participants:schoolState.connection==="connected"?schoolState.participants:[],
      userId:schoolState.user?.id,station:stationPosition,time,hidden:state.xr});
    adoptSchoolPose();
    if (activityAllowed && !followingAccountPose && schoolState.user && schoolState.world && schoolState.connection === "connected" &&
        restoredWorld === schoolState.world.id && !pendingXRView && !document.hidden &&
        (!state.xr || renderer.xr.getSession()?.visibilityState === "visible")) {
      schoolClient.sendPose({ position: userPosition().toArray(), yaw: playerYaw(),
        animation: walkingXR ? xrGait : onFootOrWings ? soundMovement.animation : undefined });
    }
    presence.update(dt, userPosition());
    if (!activityAllowed) ownAvatar.group.visible = false;
    const heldDraft = !state.xr && !xrEntering ? workshop.getHeldDraft() : null;
    const currentView = creative.getState();
    heldSTL.update({ draft: heldDraft, canEdit: Boolean(heldDraft),
      xr: state.xr || xrEntering, hidden: document.hidden || currentView.sightseeing,
      firstPerson: currentView.mode === "creative" && currentView.viewMode === "first",
      thirdPerson: currentView.mode === "creative" && currentView.viewMode !== "first" });
    syncAvatarViewButtons();
    if (!state.xr && (state.free || state.current === "region") && time > nextGroundCheck) {
      nextGroundCheck = time + 150;
      const p = camera.getWorldPosition(new THREE.Vector3());
      raycaster.set(new THREE.Vector3(p.x, 2500, p.z), down);
      const hit = raycaster.intersectObjects([...city.children, ...regionStreamer.getMeshes()], false)[0];
      ground = hit?.point.y ?? 16.5;
    }
    if (!followingAccountPose && activityAllowed && !state.xr && (state.free || state.current === "region") && creative.getState().mode === "drone") {
      const p = camera.position;
      if (p.y < ground + 2) {
        const delta = ground + 2 - p.y;
        p.y += delta;
        controls.target.y += delta;
      }
    }
  }
  if (regionManifest && time - regionUiTime > 1000) {
    regionUiTime = time;
    drawDesktopRegionMap();
    const status = regionStreamer.getState();
    $("#region-stream-status").textContent = `${status.resident}区画表示 · ${status.loading}読込中${status.errors ? " · 一部取得待ち" : ""} · 広域は軽量LOD1`;
  }
  controllerHud.update(renderer.xr.getSession()?.inputSources,
    { free: state.free, flight }, time);
  locationHud.update({ time, active: state.ready && activityAllowed && !pendingXRView,
    xr: state.xr || xrEntering, getPosition: userPosition, station: stationPosition });
  const session = renderer.xr.getSession(), panelInteractive = controllerInteractionActive(session);
  vrFieldPanel.update({ xr: state.xr, interactive: panelInteractive, time });
  let panelHover = null, leftSeen = false, rightSeen = false;
  hoveredHands.left = hoveredHands.right = null;
  if (panelInteractive) {
    for (const controller of controllers) {
      const source = trackedControllerSource(controller, session);
      if (!source || !setControllerRay(controller)) continue;
      const hand = source.handedness, hit = vrFieldPanel.hit(controllerRaycaster, { handedness: hand });
      if (updateControllerPointer(controller, source, hit, time)) {
        if (hand === "left") leftSeen = true; else rightSeen = true;
        hoveredHands[hand] = hit?.action ?? null;
      }
    }
    panelHover = hoveredHands.left === "return" || hoveredHands.right === "return" ? "return" :
      hoveredHands.right ?? hoveredHands.left;
  }
  if (!leftSeen) controllerPointers.left.hide();
  if (!rightSeen) controllerPointers.right.hide();
  vrFieldPanel.update({ xr: state.xr, interactive: panelInteractive, hovered: panelHover, hoveredHands, time });
  xrStickGuide.update({
    visible: panelInteractive && Boolean(viewerPose) && !panel.visible,
    free: state.free, movementHint: xrMovementHint(),
    groundMode: xrGround.mode, groundMessage: xrGround.message,
    left: xrTracking.leftNeutral ? xrTracking.left?.gamepad : null,
    right: xrTracking.right?.gamepad,
  }, time);
  const renderPosition = userPosition();
  if(state.ready)citySurfaceMap.update({position:renderPosition,terrain:[terrainMesh,...regionStreamer.getGroundMeshes()].filter(Boolean),buildings:[...city.children,...regionStreamer.getMeshes()].filter(m=>m.material?.userData?.fieldBuilding),quality:quality.id,xr:state.xr,enabled:fieldStyle==='game',time});
  cityLight.update({position:renderPosition, quality:quality.id, game:fieldStyle==='game', xr:state.xr,
    evening:timeOfDay==='evening', radius:regionProfiles[quality.id].radius, time,
    buildingRevision:regionStreamer.getBuildingRevision()});
  renderer.render(scene, camera);
  if (panelInteractive && viewerPose) lastXRView = captureXRView(rig, viewerPose.transform);
});
renderer.domElement.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  fail(
    new Error(
      "3D表示が中断されました。ほかのタブを閉じて再読み込みしてください。",
    ),
  );
});
// Read-only diagnostics used by local and deployed acceptance checks.
window.__okazaki = {
  getState: () => ({
    field: {style:fieldStyle,available:Boolean(fieldManifest),coreFile:fieldManifest?.core.file,
      facadeAtlasReady:facadeAtlas.uniforms.fieldFacadeReady.value===1,
      regionTiles:fieldManifest?Object.keys(fieldManifest.region).length:0,
      buildingGame:fieldUniform.value>.5,
      coreParts:city.children.map(mesh=>({name:mesh.name,gameBuilding:Boolean(mesh.material.userData.fieldBuilding),
        colorVertices:mesh.geometry.attributes.fieldColor?.count??0,textured:Boolean(mesh.material.map)}))},
    ...state,
    stationLandmark: stationLandmark.getState(),
    stationSurvey: stationSurveyVisual?.getState() ?? { hiddenTriangles: 0 },
    castleLandmark: castleLandmark.getState(),
    higashiLandmark: higashiLandmark.getState(),
    higashiTown: higashiTown.getState(),
    okashoLandmark: okashoLandmark.getState(),
    okazakiPark: okazakiPark.getState(),
    castleGuide: castleGuide.getState(),
    stationDistrict: stationDistrict.getState(),
    device: { questBrowser },
    school: schoolClient.getState(),
    activityAllowed,
    location: locationHud.getState(),
    presence: presence.getState(),
    vrWorkshop: vrWorkshop.getState(),
    workshop: workshop.getState(),
    streetScenery: streetScenery.getState(), streetKit: streetKit.getStatus(), traffic:ambientTraffic.getState(),
    audio:movementAudio.getState(), radar: radar.getState(), exhibits: exhibitLabels.getState(), timeOfDay,
    hotbar: hotbar.getState(),
    heldSTL: heldSTL.getState(),
    creative: creative.getState(),
    avatar: { ...ownAvatar.getState(), label: ownAvatarLabel.getState() },
    camera: camera.position.toArray(),
    cameraQuaternion: camera.quaternion.toArray(),
    rig: rig.position.toArray(),
    rigYaw: rig.rotation.y,
    head: state.xr
      ? camera.getWorldPosition(new THREE.Vector3()).toArray()
      : null,
    panelVisible: panel.visible && vrFieldPanel.getState().expanded,
    vrPanel: vrFieldPanel.getState(),
    pointers: { left: controllerPointers.left.getState(), right: controllerPointers.right.getState() },
    version: "1.10.22",
    vrReturn: { buttonVisible: vrReturnButton.getState().visible,
      holdProgress: vrReturnButton.getState().progress, exiting: xrExitPending,
      hasResume: hasVRResume, view: lastXRView ? {
        position: [...lastXRView.position], quaternion: [...lastXRView.quaternion],
      } : null,
      button: vrReturnButton.getState(), pendingResume: Boolean(pendingXRView), entering: xrEntering },
    ui: adaptiveUi.getState(),
    touch: touchControls.getState(),
    guide: { position: panel.position.toArray(), size: vrFieldPanel.getState().size },
    hud: controllerHud.getState(),
    xrStickGuide: xrStickGuide.getState(),
    xrGround: { ...xrGround },
    nearField:nearField.getState(),vectorStreets:vectorStreets.getState(),citySurface:citySurfaceMap.getState(),atmosphere:{fogNear:scene.fog.near,fogFar:scene.fog.far,windowGlow:eveningUniform.value},
    quality: { ...quality, terrainFile, shadows: renderer.shadowMap.enabled,
      shadowSize: cityLight.sun.shadow.map?.width ?? 0,
      terrainSize: terrainMesh?.material.map?.image
        ? [terrainMesh.material.map.image.width, terrainMesh.material.map.image.height] : null,
      outline: quality.id !== "performance" },
    simulationSeconds,
    region: { ...regionStreamer.getState(), ready: state.regionReady,
      bounds: regionManifest?.bounds ?? null, geographicBounds: regionManifest?.geographicBounds ?? null,
      availableBuildings: regionManifest?.buildings.length ?? 0,
      availableTerrain: regionManifest?.terrain.length ?? 0,
      sourceTriangles: regionManifest?.totalTriangles ?? 0,
      panelMap: vrFieldPanel.getState().tab === "region", mapRect: { ...regionMapRect },
      terrainHeights: regionStreamer.getGroundMeshes().map((mesh) => ({
        id: mesh.userData.regionTileId, ...mesh.userData.heightStats,
      })),
      profile: { ...regionProfiles[quality.id] } },
    flight: {
      horizontalSpeed: flight.horizontalSpeed,
      verticalSpeed: flight.verticalSpeed,
      config: { ...flightConfig },
    },
    target: controls.target.toArray(),
    render: {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    },
    assetSource: "PLATEAU 23202 2020",
  }),
};
goTo("overview", { preset: false });
loadCity().catch((error) =>
  fail(
    new Error(
      error.name === "TimeoutError"
        ? "読み込みに時間がかかっています。通信を確認して再読み込みしてください。"
        : error.message === "Failed to fetch"
          ? "モデルを取得できません。通信を確認して再読み込みしてください。"
          : error.message,
    ),
  ),
);
