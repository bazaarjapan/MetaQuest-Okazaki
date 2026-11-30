import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { okashoPosition } from "../src/okasho-landmark.js";
import { prepareOkashoPlaceholder, supportsOkashoReplacement } from "../src/okasho-survey.js";
import { createRegionStreamer } from "../src/region-stream.js";

const region = new URL("../public/region/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("buildings.json", region), "utf8"));
const school = manifest.tiles.find(tile => tile.id === "b-4--5");
const campusTriangles = 448;

test("the school overlay requires the original checked campus survey", () => {
  assert.ok(supportsOkashoReplacement(manifest.tiles));
  assert.equal(supportsOkashoReplacement(manifest.tiles.filter(tile => tile !== school)), false);
  for (const changed of [{ sha256: "a".repeat(64) }, { indices: school.indices + 3 }, { origin: [0, 0, 0] }]) {
    assert.equal(supportsOkashoReplacement([{ ...school, ...changed }]), false);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex([0, 1, 2]);
  assert.equal(prepareOkashoPlaceholder(geometry, school), 0);
  geometry.dispose();
});

test("the school only hides the campus faces while its own overlay is visible", async () => {
  const data = Uint8Array.from(await readFile(new URL(school.file, region))).buffer;
  const streamer = createRegionStreamer(THREE, new THREE.Group(), {
    fetchImpl: async path => {
      assert.equal(new URL(path, "https://fixture.test").pathname, "/region/" + school.file);
      return { ok: true, arrayBuffer: async () => data };
    },
  });
  try {
    streamer.setManifest({ bounds: manifest.bounds, tiles: [school] });
    streamer.update({ x: 2098, z: -2453 }, "performance");
    const deadline = Date.now() + 3000;
    while (streamer.getState().loading > 0 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 2));
    }
    assert.equal(streamer.getState().resident, 1);
    const [mesh] = streamer.getMeshes();
    streamer.setHigashiReplacement(true);
    assert.equal(streamer.getState().okashoMaskedTriangles, 0);
    streamer.setOkashoReplacement(true);
    assert.equal(streamer.getState().okashoMaskedTriangles, campusTriangles);
    assert.equal(streamer.getState().higashiMaskedTriangles, 0);
    assert.equal(mesh.geometry.drawRange.count, school.indices - campusTriangles * 3);
    streamer.setOkashoReplacement(false);
    assert.equal(streamer.getState().okashoMaskedTriangles, 0);
    assert.equal(mesh.geometry.drawRange.count, school.indices);
  } finally {
    streamer.dispose();
  }
});

test("the classroom roofs face upwards in the shipped school model", async () => {
  const bytes = await readFile(new URL("../public/station/okasho.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.position.fromArray(okashoPosition);
  scene.updateMatrixWorld(true);
  for (const [wing, x, z, roof] of [
    ["main", 2099, -2455, 31.93],
    ["second", 2087, -2417, 32.23],
    ["third", 2103, -2394, 28.37],
  ]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
    const [hit] = ray.intersectObject(scene, true);
    assert.ok(hit && hit.normal.y > 0.98 && Math.abs(hit.point.y - roof) < 0.5, `${wing} roof is visible from above`);
  }
});
