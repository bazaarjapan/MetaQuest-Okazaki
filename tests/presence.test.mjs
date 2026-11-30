import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createSchoolPresence, eyeToFeet, interpolateYaw, remoteParticipants,
  presenceColor, presenceLabel, presenceLimits } from "../src/school-presence.js";

function participant(id, extra = {}) {
  return { id, name: `生徒-${id}`, color: "#2ecc71", role: "student", position: [1, 21.65, 3], yaw: 0, ...extra };
}
function fixture(documentTarget = null) {
  let state = { user: { id: "own", role: "student" }, world: { id: "class-1" },
    connection: "connected", participants: [participant("own"), participant("other")] };
  const listeners = new Set();
  const client = { getState: () => state, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  const scene = new THREE.Scene();
  const presence = createSchoolPresence(THREE, { scene, client, documentTarget });
  return { presence, scene, client, listeners, state: () => state,
    set(value, event, changedId) {
      state = { ...state, ...value };
      for (const listener of listeners) listener(state, event, changedId);
    } };
}
function near(a, b, epsilon = 1e-7) { assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`); }

test("remote feet derive from signed eye pose without harvesting profile/email names", () => {
  assert.deepEqual(eyeToFeet([5, 20, 10]), [5, 18.35, 10]);
  for (const invalid of [null, [1, 2], [NaN, 2, 3], [0, Infinity, 0], [1e8, 2, 3]]) assert.equal(eyeToFeet(invalid), null);
  assert.equal(presenceLabel("person@example.com"), "参加者");
  assert.equal(presenceLabel("<nick>\u0000"), "nick");
  assert.equal([...presenceLabel("あ".repeat(100))].length, presenceLimits.labelCharacters);
  assert.equal(presenceColor("#ABCDEF"), "#ABCDEF");
  assert.equal(presenceColor("url(javascript:bad)"), "#4a90e2");
});

test("presence excludes local identity, duplicates, malformed poses and caps 30 students plus other teachers", () => {
  const state = { user: { id: "own" }, world: { id: "class" }, connection: "connected",
    participants: [participant("own"), participant("bad", { position: [1, NaN, 3] }),
      participant("dup"), participant("dup"), ...Array.from({ length: 35 }, (_, i) => participant(`remote-${i}`))] };
  const values = remoteParticipants(state);
  assert.equal(values.length, 33); assert.equal(new Set(values.map((entry) => entry.id)).size, 33);
  assert.ok(!values.some((entry) => ["own", "bad"].includes(entry.id)));
  for (const extra of [{ user: null }, { world: null }, { connection: "reconnecting" }]) {
    assert.deepEqual(remoteParticipants({ ...state, ...extra }), []);
  }
});

test("yaw interpolation follows shortest arc around +/-pi", () => {
  near(Math.abs(interpolateYaw(Math.PI - 0.05, -Math.PI + 0.05, 0.5)), Math.PI);
  near(interpolateYaw(0, 1, 0), 0); near(interpolateYaw(0, 1, 1), 1);
  near(interpolateYaw(0, 1, 2), 1); assert.equal(interpolateYaw(NaN, 1, 1), 0);
});

test("avatar click selects the frontmost rendered body and uses the player's eye, not the camera", () => {
  const f = fixture();
  f.set({ participants: [participant("own", { position: [1, 21.65, 7] }),
    participant("far", { position: [1, 21.65, 3] }), participant("near", { position: [1, 21.65, 5] })] });
  const ray = new THREE.Raycaster(new THREE.Vector3(1, 21.1, 8), new THREE.Vector3(0, 0, -1));
  const pick = (position = [1, 21.65, 6.5], yaw = 0) => f.presence.pickAvatar(ray, { position, yaw });
  assert.equal(pick(), null, "new avatars have not been drawn yet");
  f.presence.update(.016, new THREE.Vector3(100, 21, 8));
  assert.ok(f.presence.getState().actors.every(actor => actor.distant));
  const front = pick();
  assert.equal(front.id, "near");
  assert.ok(front.distance > 2.8 && front.distance < 3);
  assert.equal(pick([1, 21.65, 20]), null, "an unreachable avatar does not steal this click");
  assert.equal(pick([1, 21.65, 4.5]), null, "the forward-facing actor behind a visible back-facing hit cannot replace it");
  assert.equal(pick([1, 21.65, 2.1], Math.PI), null, "the reachable actor behind an out-of-range hit cannot replace it");

  f.presence.group.position.x = 2;
  assert.equal(pick(), null);
  ray.ray.origin.x = 3;
  assert.equal(pick([3, 21.65, 6.5]).id, "near", "raycast uses current scene transforms");
  f.presence.group.children[1].getObjectByName("avatar-blocks").visible = false;
  assert.equal(pick([3, 21.65, 4.5]).id, "far");
  f.set({ connection: "offline" });
  assert.equal(pick(), null);
  f.presence.dispose();
});

test("avatar click leaves visible nameplates and wings out of the hit area", () => {
  const context = { measureText: () => ({ width: 80 }), clearRect() {}, fillRect() {}, fillText() {} };
  const f = fixture({ createElement: () => ({ getContext: () => context }) });
  f.presence.update(.016);
  const avatar = f.presence.group.children[0];
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(1, 22.16, 8);
  camera.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(), camera);
  const attacker = { position: [1, 21.65, 4], yaw: 0 };
  avatar.updateWorldMatrix(true, true);
  assert.ok(ray.intersectObject(avatar.getObjectByName("school-avatar-nickname"), false).length);
  assert.equal(f.presence.pickAvatar(ray, attacker), null);

  ray.ray.origin.set(1.285, 21.25, 8);
  const wings = [avatar.getObjectByName("wing-shell-0"), avatar.getObjectByName("wing-shell-1")];
  assert.ok(ray.intersectObjects(wings, false).length);
  assert.equal(f.presence.pickAvatar(ray, attacker), null);
  f.presence.dispose();
});

test("other avatar smooths to latest eye pose; very large teleports snap rather than traversing a classroom", () => {
  const f = fixture();
  assert.equal(f.presence.getState().count, 1); assert.deepEqual(f.presence.getState().actors[0].position, [1, 20, 3]);
  f.set({ participants: [participant("other", { position: [11, 21.65, 3], yaw: 0.5 })] });
  assert.equal(f.presence.getState().actors[0].position[0], 1);
  f.presence.update(0.05);
  const after = f.presence.getState().actors[0];
  assert.ok(after.position[0] > 1 && after.position[0] < 11); assert.ok(after.yaw > 0 && after.yaw < 0.5);
  for (let i = 0; i < 30; i++) f.presence.update(0.1);
  near(f.presence.getState().actors[0].position[0], 11);
  f.set({ participants: [participant("other", { position: [1000, 31.65, 8], yaw: -1 })] });
  assert.deepEqual(f.presence.getState().actors[0].position, [1000, 30, 8]);
  assert.equal(f.presence.getState().actors[0].yaw, -1);
  f.presence.dispose();
});

test("logout, leave, disconnect and world change remove old avatar geometry and unsubscribe once", () => {
  for (const next of [{ user: null }, { world: null }, { connection: "offline" }]) {
    const f = fixture(), actor = f.presence.group.children[0];
    let disposed = 0; actor.getObjectByName("avatar-blocks").geometry.addEventListener("dispose", () => disposed++);
    f.set(next); assert.equal(f.presence.getState().count, 0); assert.equal(disposed, 1);
    assert.equal(f.presence.group.visible, false); f.presence.dispose(); f.presence.dispose();
    assert.equal(f.listeners.size, 0); assert.equal(f.scene.children.length, 0);
  }
  const f = fixture(), old = f.presence.group.children[0];
  f.set({ world: { id: "class-2" }, participants: [participant("other")] });
  assert.notEqual(f.presence.group.children[0], old); assert.equal(old.parent, null);
  assert.equal(f.presence.getState().count, 1); f.presence.dispose();
});

test("avatar nickname and approved color updates are bounded; snapshot cannot mutate renderer position", () => {
  const f = fixture(), old = f.presence.group.children[0];
  f.set({ participants: [participant("other", { color: "#e67e22", name: "myNickname" })] });
  assert.equal(f.presence.group.children[0], old);
  const view = f.presence.getState(); assert.equal(view.actors[0].name, "myNickname");
  assert.equal(view.actors[0].color, "#e67e22"); view.actors[0].position[0] = 999;
  assert.equal(f.presence.getState().actors[0].position[0], 1); f.presence.dispose();
});


test("shared room nickname updates reuse one label and leaving releases its resources", () => {
  let paints = 0;
  const context = { measureText: () => ({ width: 80 }), clearRect() {}, fillRect() {}, fillText() { paints++; } };
  const f = fixture({ createElement: () => ({ getContext: () => context }) });
  const actor = f.presence.group.children[0];
  const label = actor.children.find((child) => child.isSprite);
  let textures = 0, materials = 0;
  label.material.map.addEventListener("dispose", () => textures++);
  label.material.addEventListener("dispose", () => materials++);
  f.set({ participants: [participant("other", { name: "新しい名前🌸" })] });
  f.set({ participants: [participant("other", { name: "新しい名前🌸" })] });
  assert.equal(actor.children.filter((child) => child.isSprite).length, 1);
  assert.equal(paints, 2); assert.equal(f.presence.getState().actors[0].label.name, "新しい名前🌸");
  f.set({ connection: "reconnecting" });
  assert.equal(textures, 1); assert.equal(materials, 1); assert.equal(actor.parent, null);
  f.set({ connection: "connected", participants: [participant("other", { name: "復帰した名前" })] });
  assert.equal(f.presence.getState().actors[0].label.name, "復帰した名前");
  assert.equal(f.presence.getState().actors[0].label.count, 1); f.presence.dispose();
});

test("classmates see run and rocket motion; stale movement folds wings and stops without fresh positions", () => {
  const f = fixture();
  for (const animation of ["run", "glide", "boost", "idle"]) {
    const old = f.presence.getState().actors[0].target;
    f.set({participants:[participant("other", {position:[old[0]+1,21.65,3], animation})]});
    f.presence.update(.05); assert.equal(f.presence.getState().actors[0].animation, animation);
  }
  f.set({participants:[participant("other", {position:[10,21.65,3],animation:"boost"})]});
  for (let i=0;i<5;i++) f.presence.update(.1);
  assert.equal(f.presence.getState().actors[0].animation,"idle"); f.presence.dispose();
});

test("a low-FPS classmate keeps walking between crowded-room packets and stops on explicit idle", () => {
  const f = fixture();
  const peers = Array.from({length: 18}, (_, i) => participant("peer" + i));
  const send = (x, animation) => f.set({participants: [participant("own"),
    participant("other", {position: [x, 21.65, 3], animation}), ...peers]}, "pose", "other");
  for (let frame = 0; frame < 10; frame++) {
    if (frame % 2 === 0) send(10 + frame, "walk");
    f.presence.update(1 / 5.5);
    assert.equal(f.presence.getState().actors[0].animation, "walk");
  }
  send(18, "idle");
  f.presence.update(.01);
  assert.equal(f.presence.getState().actors[0].animation, "idle");
  f.presence.dispose();
});

test("a pose packet reads only its sender's profile and changes no other target", () => {
  const f = fixture();
  const untouched = participant("other");
  Object.defineProperty(untouched, "name", { get() { assert.fail("inspected another player's profile"); } });
  const first = participant("first", { position: [9, 21.65, 3] });
  f.set({ participants: [untouched, first] }, "pose", "first");
  f.set({ participants: [untouched, { ...first, position: [16, 21.65, 3] }] }, "pose", "first");
  f.set({}, "pose", "own");
  f.set({}, "saving");
  const actors = f.presence.getState().actors;
  assert.equal(actors.find((entry) => entry.id === "other").target[0], 1);
  assert.equal(actors.find((entry) => entry.id === "first").target[0], 16);
  f.set({ participants: [participant("other")] }, "participants");
  assert.equal(f.presence.getState().count, 1);
  f.presence.dispose();
});

test("distant classmates keep their colored body and label with one mesh draw, then regain their wings up close", () => {
  const context = { measureText: () => ({ width: 80 }), clearRect() {}, fillRect() {}, fillText() {} };
  const f = fixture({ createElement: () => ({ getContext: () => context }) });
  const actor = f.presence.group.children[0];
  const batch = actor.getObjectByName("avatar-blocks");
  const label = actor.getObjectByName("school-avatar-nickname");
  const bodyDraws = () => {
    const pieces = [];
    actor.traverseVisible((part) => { if (part.isMesh || part.isLine) pieces.push(part); });
    return pieces;
  };
  const nearby = new THREE.Vector3(1, 21.65, 3);
  const far = nearby.clone().add(new THREE.Vector3(40, 0, 0));
  f.presence.update(.05, nearby);
  assert.equal(bodyDraws().length, 3);
  f.set({ participants: [participant("other", { position: [2, 21.65, 3], animation: "boost" })] }, "pose", "other");
  f.presence.update(.05, far);
  assert.deepEqual(bodyDraws(), [batch]);
  assert.equal(label.visible, true);
  assert.equal(f.presence.getState().actors[0].distant, true);
  const revision = batch.instanceMatrix.version;
  f.presence.update(.05, nearby.clone().add(new THREE.Vector3(30, 0, 0)));
  assert.equal(batch.instanceMatrix.version, revision);
  f.presence.update(.05, nearby);
  assert.equal(f.presence.getState().actors[0].distant, false);
  assert.ok(bodyDraws().some((piece) => piece.name === "wing-membrane-0"));
  assert.equal(actor.getObjectByName("school-avatar-nickname"), label);
  f.presence.dispose();
});
