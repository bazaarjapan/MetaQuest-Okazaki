import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { castleAsset } from "../src/castle-asset.js";
import { createCastleLandmark, loadCastleModel } from "../src/castle-landmark.js";
import { castlePosition, castleYaw, keepCastleProxyRaycast, prepareCastlePlaceholder, setCastlePlaceholderHidden } from "../src/castle-site.js";
import { viewpoints } from "../src/motion.js";

test("castle replacement masks only the 60 keep triangles in the exact retained PLATEAU tile", async () => {
  const root = new URL("../public/region/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("buildings.json", root), "utf8"));
  const tile = manifest.tiles.find(entry => entry.id === "b-0--7");
  const bytes = Uint8Array.from(await readFile(new URL(tile.file, root)));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), tile.sha256);
  const original = new Uint32Array(bytes.buffer, tile.indexOffset, tile.indices);
  const geometry = new THREE.BufferGeometry();
  const quantized = new Int16Array(bytes.buffer, 0, tile.vertices * 3);
  const positions = Float32Array.from(quantized, (value, index) => tile.origin[index % 3] + value * tile.scale);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(original, 1));
  assert.equal(prepareCastlePlaceholder(geometry, { ...tile, sha256: "c".repeat(64) }), false);
  assert.equal(geometry.index.array, original);
  assert.equal(prepareCastlePlaceholder(geometry, tile), true);
  const start = 867 * 3, end = 927 * 3;
  const index = geometry.index.array;
  assert.deepEqual(index.slice(0, start), original.slice(0, start));
  assert.deepEqual(index.slice(start, -180), original.slice(end));
  assert.deepEqual(index.slice(-180), original.slice(start, end));
  setCastlePlaceholderHidden(geometry, true);
  assert.equal(geometry.drawRange.count, index.length - 180);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const point = new THREE.Vector3(castlePosition[0], 90, castlePosition[2]);
  const ray = new THREE.Raycaster(point, new THREE.Vector3(0, -1, 0));
  assert.equal(ray.intersectObject(mesh).length, 0);
  keepCastleProxyRaycast(mesh);
  const hit = ray.intersectObject(mesh)[0];
  assert.ok(Math.abs(hit.point.y - 38.524) < .01);
  assert.equal(geometry.drawRange.count, index.length - 180, "raycast leaves detailed rendering intact");
  setCastlePlaceholderHidden(geometry, false);
  assert.equal(geometry.drawRange.count, original.length);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), tile.sha256);
  assert.ok(viewpoints.castle.position.every(Number.isFinite));
});

function fixtureModel() {
  const geometry = new THREE.BoxGeometry(20, 32, 28);
  const source = geometry.index.array, index = new Uint16Array(castleAsset.triangles * 3);
  for (let i = 0; i < index.length; i++) index[i] = source[i % source.length];
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
}
const near = { x: castlePosition[0] + 50, z: castlePosition[2] };
const far = { x: castlePosition[0] + 950, z: castlePosition[2] };
const settled = () => new Promise(resolve => setImmediate(resolve));

test("castle loads on approach and restores the placeholder when the viewer moves away", async () => {
  const scene = new THREE.Scene(), changes = [];
  let count = 0, finish;
  const load = () => { count++; return new Promise(resolve => { finish = resolve; }); };
  const landmark = createCastleLandmark(scene, { load, onVisibility: visible => changes.push(visible) });
  landmark.update(far, true, 1);
  assert.equal(count, 0);
  landmark.update(near, true, 2);
  landmark.update(near, true, 3);
  assert.equal(count, 1);
  assert.equal(landmark.getState().status, "loading");
  landmark.update(far, true, 4);
  const model = fixtureModel();
  finish(model);
  await settled();
  assert.equal(landmark.getState().status, "ready");
  assert.equal(landmark.getState().visible, false);
  assert.deepEqual(changes, []);
  landmark.update(near, true, 5);
  assert.equal(model.visible, true);
  assert.equal(model.rotation.y, castleYaw);
  assert.deepEqual(model.position.toArray(), [...castlePosition]);
  landmark.update(far, true, 6);
  assert.equal(model.visible, false);
  assert.deepEqual(changes, [true, false]);
  assert.equal(count, 1);
});

test("missing or unverified castle data leaves the original map visible", async () => {
  const changes = [], scene = new THREE.Scene();
  let requests = 0;
  const landmark = createCastleLandmark(scene, {
    load: async () => { requests++; throw Error("asset missing"); },
    onVisibility: visible => changes.push(visible),
  });
  landmark.update(near, true, 0);
  await settled();
  landmark.update(near, true, 500);
  assert.equal(requests, 1);
  assert.equal(landmark.getState().status, "unavailable");
  assert.equal(scene.children.length, 0);
  assert.deepEqual(changes, []);
  await assert.rejects(loadCastleModel(async () => new Response(new Uint8Array(castleAsset.bytes - 1))), /size mismatch/);
  await assert.rejects(loadCastleModel(async () => new Response(new Uint8Array(castleAsset.bytes))), /hash mismatch/);
});
