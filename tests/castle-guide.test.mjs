import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { castleGuideSite, createCastleGuide } from "../src/castle-guide.js";

test("the VR floor reference keeps the guide within reach when the viewer hovers at ground clearance", () => {
  const { x, z, ground } = castleGuideSite;
  const guide = createCastleGuide(THREE, { scene: new THREE.Scene(), heightAt: () => ground });
  const observer = new THREE.Vector3(x, ground + 3.8, z - 3.8);

  guide.update(observer, 0, true);
  assert.equal(guide.getState().nearby, false);

  guide.update(observer, 16, true, ground + 2);
  assert.equal(guide.getState().nearby, true);

  guide.update(observer, 32, true, ground + 6);
  assert.equal(guide.getState().nearby, false);
});
