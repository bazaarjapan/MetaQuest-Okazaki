import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { avatarDesign } from "../src/avatar-design.js";
import { createBlockAvatar } from "../src/block-avatar.js";

const legacyDesign = {
  hairStyle: "bob", face: "smile", outfit: "jacket",
  accessory: "glasses", skinTone: "sand", hairColor: "ink",
};

const fashion = {
  hairStyle: ["long", "braids", "wolf", "side-braid", "afro", "undercut"],
  outfit: ["varsity", "cardigan", "street", "sailor", "techwear", "festival"],
  bottom: ["pleated", "aline", "cargo"],
};

test("legacy avatar designs retain their exact API shape and only the optional bottom may be absent", () => {
  assert.deepEqual(avatarDesign(legacyDesign), legacyDesign);
  assert.deepEqual(avatarDesign({ ...legacyDesign, bottom: "classic" }), legacyDesign);
  assert.deepEqual(avatarDesign({ ...legacyDesign, bottom: "aline" }), { ...legacyDesign, bottom: "aline" });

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
    ...legacyDesign, hairStyle: "afro", face: "freckles", outfit: "festival", bottom: "pleated",
  };
  avatar.setDesign(denseDesign);
  const batch = solidBatch(avatar), nearCount = batch.count;
  const distantBatch = solidBatch(avatar, true);
  assert.equal(distantBatch, batch);
  assert.ok(nearCount <= 72);
  assert.ok(distantBatch.count <= 52 && distantBatch.count < nearCount);
  assert.equal(solidBatch(avatar).count, nearCount);

  avatar.setDesign(legacyDesign);
  assert.deepEqual(transforms(avatar), legacyTransforms);
});

