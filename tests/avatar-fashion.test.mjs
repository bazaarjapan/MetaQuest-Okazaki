import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { avatarDesign, avatarOptions } from "../src/avatar-design.js";
import { createBlockAvatar } from "../src/block-avatar.js";

const legacyDesign = {
  hairStyle: "bob", face: "smile", outfit: "jacket",
  accessory: "glasses", skinTone: "sand", hairColor: "ink",
};

const newSkirts = ["plaid", "denim", "long-skirt", "tulle", "sport-skirt"];
const newHair = ["bald", "giant-afro", "mohawk", "giant-mohawk"];
const fashion = {
  hairStyle: ["long", "pony", "twin-tails", "braids", "wolf", "side-braid", "afro", "undercut", ...newHair],
  outfit: ["varsity", "cardigan", "street", "sailor", "techwear", "festival"],
  bottom: ["pleated", "aline", "cargo", ...newSkirts],
};

test("legacy avatar designs retain their exact API shape and only the optional bottom may be absent", () => {
  assert.deepEqual(avatarDesign(legacyDesign), legacyDesign);
  assert.deepEqual(avatarDesign({ ...legacyDesign, bottom: "classic" }), legacyDesign);
  assert.deepEqual(avatarDesign({ ...legacyDesign, bottom: "aline" }), { ...legacyDesign, bottom: "aline" });
  assert.equal(avatarDesign({ ...legacyDesign, hairStyle: "long" }).hairStyle, "long");
  assert.match(avatarOptions.hairStyle.find(([id]) => id === "long")[1], /ロングヘア.*ストレート/);

  const { hairStyle, ...missingHair } = legacyDesign;
  for (const invalid of [missingHair, [legacyDesign], { ...legacyDesign, bottom: null },
    { ...legacyDesign, bottom: "unknown" }, { ...legacyDesign, outfit: "unknown" },
    { ...legacyDesign, bottom: "pleated", extra: "not a design field" }]) {
    assert.equal(avatarDesign(invalid), null);
  }
});

function solidBatch(avatar, distant = false) {
  avatar.update({ distant });
  return avatar.group.getObjectByName("avatar-blocks");
}

function transforms(avatar) {
  const batch = solidBatch(avatar);
  return Array.from(batch.instanceMatrix.array.subarray(0, batch.count * 16));
}

function renderedMeshes(avatar) {
  let count = 0;
  avatar.group.traverseVisible(part => { if (part.isMesh) count++; });
  return count;
}

function batchTop(batch) {
  const matrix = new THREE.Matrix4();
  let highest = -Infinity;
  for (let instance = 0; instance < batch.count; instance++) {
    batch.getMatrixAt(instance, matrix);
    const values = matrix.elements;
    const halfHeight = (Math.abs(values[1]) + Math.abs(values[5]) + Math.abs(values[9])) / 2;
    highest = Math.max(highest, values[13] + halfHeight);
  }
  return highest;
}

test("new avatar styles have distinct instanced silhouettes and keep the shared remote draw", (t) => {
  const avatar = createBlockAvatar(THREE, { identity: "fashion-preview", batchBlocks: true });
  t.after(() => avatar.dispose());
  avatar.setDesign(legacyDesign);
  const legacyTransforms = transforms(avatar), legacyDraws = renderedMeshes(avatar);

  for (const [field, choices] of Object.entries(fashion)) {
    const silhouettes = new Set([JSON.stringify(legacyTransforms)]);
    for (const option of choices) {
      const design = { ...legacyDesign, [field]: option };
      avatar.setDesign(design);
      const silhouette = transforms(avatar);
      assert.deepEqual(avatar.getState().design, design);
      assert.ok(silhouette.every(Number.isFinite), option);
      assert.equal(renderedMeshes(avatar), legacyDraws, option);
      const signature = JSON.stringify(silhouette);
      assert.ok(!silhouettes.has(signature), field + " " + option);
      silhouettes.add(signature);
    }
  }

  const denseDesign = {
    ...legacyDesign, face: "freckles", outfit: "festival",
  };
  for (const hairStyle of ["afro", "twin-tails", ...newHair]) {
    for (const bottom of ["pleated", ...newSkirts]) {
      const look = hairStyle + " " + bottom;
      avatar.setDesign({ ...denseDesign, hairStyle, bottom });
      const batch = solidBatch(avatar), nearCount = batch.count;
      const distantBatch = solidBatch(avatar, true);
      assert.equal(distantBatch, batch, look);
      assert.ok(nearCount <= 72, look + " near " + nearCount);
      assert.ok(distantBatch.count <= 52 && distantBatch.count < nearCount, look + " distant " + distantBatch.count);
      assert.equal(solidBatch(avatar).count, nearCount, look);
    }
  }

  avatar.setDesign(legacyDesign);
  assert.deepEqual(transforms(avatar), legacyTransforms);
});

test("twin tails remain on both sides behind the shoulders with or without headwear", (t) => {
  const avatar = createBlockAvatar(THREE, { identity: "twin-tails-preview", batchBlocks: true });
  const matrix = new THREE.Matrix4(), center = new THREE.Vector3();
  t.after(() => avatar.dispose());
  for (const accessory of ["none", "cap", "beanie", "helmet", "headphones"]) {
    avatar.setDesign({ ...legacyDesign, hairStyle: "twin-tails", accessory });
    for (const distant of [false, true]) {
      const batch = solidBatch(avatar, distant);
      const sides = new Set();
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, matrix);
        const { x, y, z } = center.setFromMatrixPosition(matrix);
        if (Math.abs(x) > .28 && y > .35 && y < .55 && z > .15) sides.add(Math.sign(x));
      }
      assert.ok(sides.has(-1) && sides.has(1), accessory);
      assert.ok(batchTop(batch) + 1 < 1.96, accessory);
    }
  }
});

test("the tall hair remains visibly larger at both avatar detail levels", (t) => {
  const avatar = createBlockAvatar(THREE, { identity: "hair-preview", batchBlocks: true });
  t.after(() => avatar.dispose());
  for (const distant of [false, true]) {
    const tops = new Map();
    for (const hairStyle of ["afro", ...newHair]) {
      avatar.setDesign({ ...legacyDesign, hairStyle });
      const batch = solidBatch(avatar, distant);
      const top = batchTop(batch);
      assert.ok(top < batch.boundingSphere.radius, hairStyle);
      tops.set(hairStyle, top);
    }
    assert.ok(tops.get("afro") > tops.get("bald") + .15);
    assert.ok(tops.get("mohawk") > tops.get("bald") + .15);
    assert.ok(tops.get("giant-afro") > tops.get("afro") + .25);
    assert.ok(tops.get("giant-mohawk") > tops.get("mohawk") + .25);
  }
});
