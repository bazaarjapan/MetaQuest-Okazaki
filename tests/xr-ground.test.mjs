import { test } from "node:test";
import assert from "node:assert/strict";
import { createSurfaceIndex } from "../src/placement.js";
import { findXRLanding, findXRLevelContact, sampleXRFootHeight, sampleXRWalkHeight } from "../src/xr-ground.js";

function ground(x0, z0, x1, z1, height) {
  const a = [x0, height(x0), z0], b = [x0, height(x0), z1];
  const c = [x1, height(x1), z0], d = [x1, height(x1), z1];
  return createSurfaceIndex(new Float32Array([...a, ...b, ...c, ...c, ...b, ...d]));
}

const bounds = [-20, -20, 20, 20];
const flat = ground(...bounds, () => 16);
const flatHeight = () => 16;

test("Quest lands directly beneath the viewer and never substitutes another position", () => {
  const roof = ground(-4, -4, -1, -1, () => 65);
  const environment = { terrain: flat, obstacles: [roof], bounds };
  assert.equal(findXRLanding(0, 0, () => environment, flatHeight), 16);
  assert.equal(findXRLanding(-2, -2, () => environment, flatHeight), null);
  const occupied = [{ min: { x: -.5, z: -.5 }, max: { x: .5, z: .5 } }];
  assert.equal(findXRLanding(0, 0, () => environment, flatHeight, occupied), null);
});

test("Quest rejects unavailable, steep, or blocked ground at the contact point", () => {
  assert.equal(findXRLanding(0, 0, () => ({ error: "terrain still loading" }), flatHeight), null);
  assert.equal(findXRLanding(0, 0, () => ({ terrain: ground(...bounds, x => x), bounds }), x => x), null);
  const obstacle = ground(-9, -9, 9, 9, () => 65);
  assert.equal(findXRLanding(0, 0, () => ({ terrain: flat, obstacles: [obstacle], bounds }), flatHeight), null);
  const patches = [ground(-20, -20, .1, 20, () => 16), ground(.2, -20, 20, 20, () => 16)];
  assert.equal(findXRLanding(0, 0, () => ({ terrain: patches, bounds }), flatHeight), null);
});

test("landing and the next walking frame use the same loaded terrain at a seam", () => {
  const environment = () => ({ terrain: flat, bounds });
  const overlap = () => 18;
  const landing = findXRLanding(0, 0, environment, overlap);
  assert.equal(landing, 18);
  assert.equal(sampleXRWalkHeight(overlap, { x: 0, z: 0 }, { x: .1, z: 0 }, landing), 18);
  assert.equal(findXRLanding(0, 0, environment, () => null), null);
});

test("level flight finds contact along the requested path without raising the viewer", () => {
  const from = { x: 0, z: 0 }, to = { x: .12, z: 0 };
  const slope = x => 16 + x / 2;
  const level = 16.17;
  const contact = findXRLevelContact(slope, from, to, level, sampleXRFootHeight(slope, to.x, to.z));
  assert.ok(contact.x > 0 && contact.x < to.x);
  const floor = sampleXRFootHeight(slope, contact.x, contact.z);
  assert.ok(floor <= level && level - floor <= .005);
  const step = x => x > .34 ? 18 : 16;
  assert.equal(findXRLevelContact(step, from, to, level, 18), null);
});

test("walking follows terrain while checking the whole path for gaps and steps", () => {
  const start = { x: 0, z: 0 }, end = { x: 1, z: 0 };
  assert.equal(sampleXRFootHeight(x => x > .2 ? null : 16, 0, 0), null);
  assert.equal(sampleXRWalkHeight(x => 16 + x / 2, start, end, 16), 16.64);
  assert.equal(sampleXRWalkHeight(x => x > .45 && x < .55 ? null : 16, start, end, 16), null);
  assert.equal(sampleXRWalkHeight(x => x > .5 ? 17 : 16, start, end, 16), null);
  assert.equal(sampleXRWalkHeight(x => 16 + 3 * x, start, { x: .1, z: 0 }, 16.84), null);
});
