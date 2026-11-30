import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { okashoGroundingSurveys } from "../src/okasho-building-survey.js";
import { createBuildingGrounding } from "../src/survey-building-ground.js";
import { createRegionStreamer } from "../src/region-stream.js";
import { decodeRegionMesh } from "../worker/regional-placement.mjs";

const region = new URL("../public/region/", import.meta.url);
const { tiles } = JSON.parse(await readFile(new URL("buildings.json", region), "utf8"));
const tileNamed = id => tiles.find(tile => tile.id === id);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const { align, footings } = createBuildingGrounding(okashoGroundingSurveys);

async function originalTile(id) {
  const tile = tileNamed(id);
  const source = Uint8Array.from(await readFile(new URL(tile.file, region)));
  assert.equal(hash(source), tile.sha256);
  const { positions, indices } = decodeRegionMesh(source.buffer, tile);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return { tile, source, geometry };
}

function baseHeight(geometry, from, to) {
  const indices = geometry.index.array.subarray(from * 3, to * 3);
  return indices.reduce((height, vertex) => Math.min(height, geometry.attributes.position.getY(vertex)), Infinity);
}

test("all directly grounded school-area faces move as complete shells and spare unrelated faces", async () => {
  let totalMoved = 0;
  for (const [id, survey] of okashoGroundingSurveys) {
    const { tile, source, geometry } = await originalTile(id);
    const index = geometry.index.array.slice(), xyz = geometry.attributes.position.array;
    const original = xyz.slice(), expected = new Int16Array(index.length / 3);
    for (const [cm, ...ranges] of survey.drops ?? []) {
      for (const [start, end] of ranges) expected.fill(cm, start, end);
    }
    const moved = align(geometry, tile);
    assert.equal(moved, expected.filter(value => value > 0).length, id);
    totalMoved += moved;
    assert.deepEqual(geometry.index.array, index);
    for (let i = 0; i < index.length; i++) {
      const at = index[i] * 3, drop = expected[Math.floor(i / 3)] / 100;
      assert.equal(xyz[at], original[at]);
      assert.ok(Math.abs(original[at + 1] - xyz[at + 1] - drop) < .00001, `${id} face ${Math.floor(i / 3)}`);
      assert.equal(xyz[at + 2], original[at + 2]);
    }
    assert.equal(hash(source), tile.sha256);
    geometry.dispose();
  }
  assert.equal(totalMoved, 597);
});

test("a west-side shell reaches surveyed terrain without changing the nearby school model", async () => {
  const { tile, geometry } = await originalTile("b-3--6");
  // Lowest rendered grade beneath b-3--6 faces 3419–3430 is 18.511 m
  // at x=1961.258, z=-2543.174 (measured against the live GSI terrain mesh).
  const measuredGround = 18.511;
  const before = baseHeight(geometry, 3419, 3431);
  assert.ok(before - measuredGround > 1.48 && before - measuredGround < 1.51);
  assert.ok(align(geometry, tile) > 0);
  const after = baseHeight(geometry, 3419, 3431);
  assert.ok(Math.abs(before - after - 1.48) < .00001);
  assert.ok(Math.abs(after - measuredGround) < .03);
  geometry.dispose();

  const campus = await originalTile("b-4--5");
  const original = [baseHeight(campus.geometry, 4869, 4901), baseHeight(campus.geometry, 2728, 2776)];
  align(campus.geometry, campus.tile);
  assert.deepEqual([baseHeight(campus.geometry, 4869, 4901), baseHeight(campus.geometry, 2728, 2776)], original);
  campus.geometry.dispose();
  assert.equal(hash(await readFile(new URL("../public/station/okasho.glb", import.meta.url))),
    "126a9dd578042429f015e4710687a30d3745e0c0226b3afdc389a4ccf212a0fc");
});

test("the rear-wing footing spans the exposed slope without shifting its intact shell", async () => {
  const { tile, geometry } = await originalTile("b-4--5");
  const before = baseHeight(geometry, 4078, 4106);
  align(geometry, tile);
  assert.equal(baseHeight(geometry, 4078, 4106), before);
  assert.ok(before - 19.46 > 1.06);
  geometry.dispose();

  const positions = footings(tile);
  assert.ok(positions instanceof Float32Array && positions.length > 0 && positions.length % 9 === 0);
  const corner = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.hypot(positions[i] - 2065.02, positions[i + 2] + 2353.88) < .01) corner.push(positions[i + 1]);
  }
  assert.ok(corner.some(y => Math.abs(y - 20.55) < .01));
  assert.ok(corner.some(y => y < 19.46 && y > 19.30));
  const footingGeometry = new THREE.BufferGeometry();
  footingGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.MeshBasicMaterial(), mesh = new THREE.Mesh(footingGeometry, material);
  const ray = new THREE.Raycaster(new THREE.Vector3(2085.83, 20.18, -2353), new THREE.Vector3(0, 0, -1), 0, 8);
  const [hit] = ray.intersectObject(mesh, false);
  assert.ok(hit && Math.abs(hit.point.z + 2356.12) < .01);
  footingGeometry.dispose(); material.dispose();
});

test("changed source metadata leaves school-area building coordinates intact", async () => {
  const { tile, geometry } = await originalTile("b-3--6");
  const before = geometry.attributes.position.array.slice();
  for (const patch of [{ sha256: "a".repeat(64) }, { indices: tile.indices - 3 }, { origin: [0, 0, 0] },
    { scale: .04 }, { id: "outside-school" }]) {
    const changed = { ...tile, ...patch };
    assert.equal(align(geometry, changed), 0);
    assert.equal(footings(changed), null);
  }
  geometry.setIndex([0, 1, 2]);
  assert.equal(align(geometry, tile), 0);
  assert.deepEqual(geometry.attributes.position.array, before);
  geometry.dispose();
});

test("streamed school-area footings participate in camera rays and respect the campus replacement", async () => {
  const { tile, source, geometry } = await originalTile("b-4--5");
  geometry.dispose();
  const group = new THREE.Group();
  const streamer = createRegionStreamer(THREE, group, {
    fetchImpl: async path => {
      assert.equal(new URL(path, "https://fixture.test").pathname, "/region/" + tile.file);
      return { ok: true, arrayBuffer: async () => source.buffer };
    },
  });
  try {
    streamer.setManifest({ tiles: [tile] });
    streamer.update([2085.83, 20.18, -2353], "performance");
    const deadline = Date.now() + 3000;
    while (streamer.getState().loading > 0 && Date.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 2));
    assert.equal(streamer.getState().resident, 1);
    group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(2085.83, 20.18, -2353), new THREE.Vector3(0, 0, -1), 0, 8);
    assert.equal(ray.intersectObjects(streamer.getMeshes(), false).length, 0);
    const hits = ray.intersectObjects(streamer.getCameraMeshes(), false);
    assert.ok(hits.length > 0 && Math.abs(hits[0].point.z + 2356.12) < .01);
    assert.equal(hits[0].object.userData.regionType, "building", "the footing also occludes world interactions");
    const fallback = streamer.getMeshes()[0].getObjectByName("okasho-campus-fallback-footings");
    assert.ok(fallback?.visible && streamer.getCameraMeshes().includes(fallback));
    assert.equal(fallback.userData.regionType, "building");
    const fallbackRay = new THREE.Raycaster(new THREE.Vector3(2050, 20.18, -2379), new THREE.Vector3(0, 0, -1), 0, 6);
    assert.ok(fallbackRay.intersectObject(fallback, false).length > 0);
    const reserved = tile.triangles + (footings(tile).length + footings(tile, { fallback: true }).length) / 9;
    assert.equal(streamer.getState().triangles, reserved);
    streamer.setOkashoReplacement(true);
    assert.equal(streamer.getState().okashoMaskedTriangles, 448);
    assert.equal(ray.intersectObjects(streamer.getCameraMeshes(), false)[0]?.object, hits[0].object);
    assert.equal(fallback.visible, false);
    assert.ok(!streamer.getCameraMeshes().includes(fallback));
    assert.equal(streamer.getState().triangles, reserved);
    streamer.setOkashoReplacement(false);
    assert.ok(fallback.visible && streamer.getCameraMeshes().includes(fallback));
  } finally {
    streamer.dispose();
  }
});
