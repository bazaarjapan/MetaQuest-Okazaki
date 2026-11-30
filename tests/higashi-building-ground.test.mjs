import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { alignHigashiBuildings, higashiFootingPositions } from "../src/higashi-building-ground.js";
import { createRegionStreamer } from "../src/region-stream.js";
import { regionProfiles } from "../src/region-plan.js";

const region = new URL("../public/region/", import.meta.url);
const { tiles } = JSON.parse(await readFile(new URL("buildings.json", region), "utf8"));

async function originalTile(id) {
  const tile = tiles.find(item => item.id === id);
  const raw = Uint8Array.from(await readFile(new URL(tile.file, region))).buffer;
  const xyz = Float32Array.from(new Int16Array(raw, 0, tile.vertices * 3),
    (value, i) => tile.origin[i % 3] + value * tile.scale);
  const index = new Uint32Array(raw, tile.indexOffset, tile.indices);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(xyz, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return { tile, geometry, before: xyz.slice() };
}

function assertFaceDrop({ geometry, before }, face, expectedDrop) {
  const actual = geometry.attributes.position.array;
  for (const vertex of geometry.index.array.subarray(face * 3, face * 3 + 3)) {
    const i = vertex * 3;
    assert.equal(actual[i], before[i]);
    assert.ok(Math.abs(before[i + 1] - actual[i + 1] - expectedDrop) < 1e-5);
    assert.equal(actual[i + 2], before[i + 2]);
  }
}

test("reviewed station buildings translate as solids and keep one drop across their tile boundary", async () => {
  const north = await originalTile("b-2--7");
  const station = await originalTile("b-2--6");
  assert.equal(alignHigashiBuildings(north.geometry, north.tile), 69);
  assert.equal(alignHigashiBuildings(station.geometry, station.tile), 187);
  assertFaceDrop(north, 221, 3.75);
  assertFaceDrop(north, 6706, 3.08);
  assertFaceDrop(station, 12175, 3.08);
  assertFaceDrop(north, 4406, 3.47);
  assertFaceDrop(station, 11341, 3.47);
  assertFaceDrop(station, 10453, 0); // Building with a hand-authored frontage.
  assertFaceDrop(station, 11991, 0); // East station and pedestrian deck proxy.
  assert.equal(station.geometry.index.count, station.tile.indices);
  north.geometry.dispose();
  station.geometry.dispose();
});

test("grounding does not apply if the original building survey metadata changes", async () => {
  const { tile, geometry, before } = await originalTile("b-2--7");
  assert.equal(alignHigashiBuildings(geometry, { ...tile, sha256: "b".repeat(64) }), 0);
  assert.deepEqual(geometry.attributes.position.array, before);
  geometry.dispose();
});

test("the west hillside footing closes the opening below the intact building", () => {
  const tile = tiles.find(item => item.id === "b-1--6");
  const positions = higashiFootingPositions(tile);
  assert.ok(positions.length > 0 && positions.length <= 40 * 9 && positions.length % 9 === 0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  const ray = new THREE.Raycaster(new THREE.Vector3(836, 48.3, -2748), new THREE.Vector3(0, 0, 1));
  const [hit] = ray.intersectObject(mesh);
  assert.ok(hit && Math.abs(hit.point.z - (-2743.343)) < .05);
  assert.equal(higashiFootingPositions({ ...tile, origin: [0, 0, 0] }), null);
  geometry.dispose(); material.dispose();
});

test("the streamer includes the west footing in camera rays and plans for its GPU triangles", async () => {
  const tile = tiles.find(item => item.id === "b-1--6");
  const source = Uint8Array.from(await readFile(new URL(tile.file, region))).buffer;
  const group = new THREE.Group();
  const streamer = createRegionStreamer(THREE, group, {
    fetchImpl: async url => {
      if (new URL(url, "https://fixture.test").pathname === "/region/" + tile.file)
        return { ok: true, arrayBuffer: async () => source };
      return { ok: false, status: 404 };
    },
  });
  const footingTriangles = higashiFootingPositions(tile).length / 9;
  try {
    streamer.setManifest({ tiles });
    streamer.update([-300, 40, -2600], "balanced");
    const planned = streamer.getState().wantedIds;
    assert.ok(planned.includes(tile.id));
    const total = tiles.filter(item => planned.includes(item.id)).reduce((sum, item) => sum + item.triangles, footingTriangles);
    assert.ok(total <= regionProfiles.balanced.maxTriangles);

    streamer.setManifest({ tiles: [tile] });
    streamer.update([830, 48, -2744], "balanced");
    const deadline = Date.now() + 3000;
    while (streamer.getState().resident === 0 && Date.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 2));
    group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(836, 48.3, -2748), new THREE.Vector3(0, 0, 1), 0, 5);
    assert.equal(ray.intersectObjects(streamer.getMeshes(), false).length, 0);
    assert.equal(ray.intersectObjects(streamer.getCameraMeshes(), false)[0]?.object.name, "higashi-hillside-building-footing");
    assert.equal(streamer.getState().triangles, tile.triangles + footingTriangles);
  } finally {
    streamer.dispose();
  }
});
