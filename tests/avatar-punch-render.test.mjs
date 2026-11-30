import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBlockAvatar } from "../src/block-avatar.js";
import { createSchoolPresence } from "../src/school-presence.js";

test("cartoon punch and flinch move only avatar joints on a wall clock", () => {
  const avatar = createBlockAvatar(THREE), leftArm = avatar.group.getObjectByName("left-arm");
  const head = avatar.group.getObjectByName("head"), rightArm = avatar.group.getObjectByName("right-arm");
  const basePose = { position: [12, 3, -4], yaw: .8, pitch: .1, time: 2 };
  const update = (actionTime) => avatar.update({ ...basePose, actionTime });
  avatar.setHolding(true);
  update(10);
  const leftRest = leftArm.position.toArray(), handRest = avatar.hand.getWorldPosition(new THREE.Vector3()).toArray();
  const rightRest = rightArm.matrix.toArray();

  avatar.startPunch(10);
  update(10.12);
  assert.equal(avatar.getState().punching, true);
  assert.ok(leftArm.position.z < leftRest[2] - .18);
  assert.deepEqual(rightArm.matrix.toArray(), rightRest);
  assert.deepEqual(avatar.hand.getWorldPosition(new THREE.Vector3()).toArray(), handRest);
  assert.deepEqual(avatar.getState().position, basePose.position);
  assert.equal(avatar.getState().yaw, basePose.yaw);
  update(10.5);
  assert.equal(avatar.getState().punching, false);
  assert.deepEqual(leftArm.position.toArray(), leftRest);

  avatar.startHit(20);
  update(20.06);
  assert.equal(avatar.getState().reactingToHit, false);
  update(20.17);
  assert.equal(avatar.getState().reactingToHit, true);
  assert.ok(head.rotation.z > .12);
  assert.deepEqual(rightArm.matrix.toArray(), rightRest);
  avatar.clearPunches(); update(20.19);
  assert.equal(head.rotation.z, 0);
  assert.equal(avatar.getState().reactingToHit, false);
  avatar.dispose();
});

test("idle batch redraws during a nearby punch, resets once and skips distant poses", () => {
  const avatar = createBlockAvatar(THREE, { batchBlocks: true });
  const mesh = avatar.group.getObjectByName("avatar-blocks");
  avatar.update({ actionTime: 1 });
  const baseline = [...mesh.instanceMatrix.array];
  const v0 = mesh.instanceMatrix.version;
  avatar.startPunch(1);
  avatar.update({ actionTime: 1.12 });
  assert.ok(mesh.instanceMatrix.version > v0);
  assert.notDeepEqual([...mesh.instanceMatrix.array], baseline);
  avatar.update({ actionTime: 1.4 });
  assert.deepEqual([...mesh.instanceMatrix.array], baseline);
  const v1 = mesh.instanceMatrix.version;
  avatar.update({ actionTime: 1.41 });
  assert.equal(mesh.instanceMatrix.version, v1);

  avatar.update({ actionTime: 2, distant: true });
  const v2 = mesh.instanceMatrix.version;
  avatar.startPunch(2);
  avatar.update({ actionTime: 2.12, distant: true });
  assert.equal(avatar.getState().punching, false);
  assert.equal(mesh.instanceMatrix.version, v2);
  avatar.update({ actionTime: 2.7 });
  assert.equal(avatar.getState().punching, false);
  assert.equal(avatar.group.getObjectByName("avatar-blocks"), mesh);
  avatar.dispose();
});

test("room presence animates only the reported pair and forgets it on restore", () => {
  const participants = ["actor", "target", "bystander"].map((id, index) => ({
    id, position: [index, 10, 2], yaw: 0,
  }));
  const state = { user: { id: "self" }, world: { id: "room" }, connection: "connected", participants,
    restoreCommit: null };
  let receive;
  const client = { getState: () => state, subscribe(fn) { receive = fn; return () => {}; } };
  const presence = createSchoolPresence(THREE, { scene: new THREE.Scene(), client, documentTarget: null });
  const poses = () => presence.getState().actors.map(({ punching, reactingToHit, position }) =>
    ({ punching, reactingToHit, position }));
  const original = poses();
  presence.playPunch("actor", "target", 2);
  presence.update(.05, new THREE.Vector3(), 2.17);
  const [actor, target, bystander] = poses();
  assert.deepEqual(actor, { ...original[0], punching: true });
  assert.deepEqual(target, { ...original[1], reactingToHit: true });
  assert.deepEqual(bystander, original[2]);
  receive({ ...state, restoreCommit: "new-epoch" }, "room");
  presence.update(.05, new THREE.Vector3(), 2.18);
  assert.deepEqual(poses(), original);
  presence.dispose();
});
