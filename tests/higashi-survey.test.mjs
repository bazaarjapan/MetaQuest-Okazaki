import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { createRegionStreamer } from "../src/region-stream.js";
import {
  keepHigashiProxyRaycast,
  prepareHigashiPlaceholder,
  setHigashiPlaceholderHidden,
  supportsHigashiReplacement,
} from "../src/higashi-survey.js";

const region = new URL("../public/region/", import.meta.url);
const sites = [
  { id: "b-1--6", point: [965, -2914], ranges: [[14182, 14222], [14517, 14535], [15681, 15727], [15767, 15777], [17259, 17282]] },
  { id: "b-2--6", point: [1031, -2876.8], ranges: [[11281, 11299], [11335, 11341], [11991, 12043], [12563, 12572], [13048, 13072]] },
];
const manifest = JSON.parse(await readFile(new URL("buildings.json", region), "utf8"));
const tiles = sites.map(({ id }) => manifest.tiles.find(tile => tile.id === id));

test("Higashi-Okazaki reuses only the two original compatible survey tiles", () => {
  assert.ok(supportsHigashiReplacement(tiles));
  assert.equal(supportsHigashiReplacement(tiles.slice(0, 1)), false);
  for (const change of [{ sha256: "a".repeat(64) }, { scale: 0.01 }, { origin: [0, 0, 0] }]) {
    assert.equal(supportsHigashiReplacement([tiles[0], { ...tiles[1], ...change }]), false);
  }
});

test("Higashi-Okazaki hides only station survey faces and keeps raycasts and original bytes", async () => {
  for (const [i, tile] of tiles.entries()) {
    const raw = Uint8Array.from(await readFile(new URL(tile.file, region)));
    assert.equal(createHash("sha256").update(raw).digest("hex"), tile.sha256);
    const original = new Uint32Array(raw.buffer, tile.indexOffset, tile.indices);
    const geometry = new THREE.BufferGeometry();
    const positions = Float32Array.from(new Int16Array(raw.buffer, 0, tile.vertices * 3),
      (value, index) => tile.origin[index % 3] + value * tile.scale);
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(original, 1));
    const material = new THREE.MeshBasicMaterial();
    const mesh = new THREE.Mesh(geometry, material);
    const { point: [x, z], ranges } = sites[i];
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 90, z), new THREE.Vector3(0, -1, 0));
    const originalHit = ray.intersectObject(mesh)[0];
    assert.ok(originalHit);
    assert.equal(prepareHigashiPlaceholder(geometry, { ...tile, sha256: "c".repeat(64) }), 0);
    assert.equal(geometry.index.array, original);

    const hidden = prepareHigashiPlaceholder(geometry, tile);
    const removed = [], kept = [];
    for (let face = 0; face < original.length / 3; face++) {
      const target = ranges.some(([start, end]) => face >= start && face < end) ? removed : kept;
      target.push(...original.subarray(face * 3, face * 3 + 3));
    }
    assert.equal(hidden, removed.length);
    assert.deepEqual(geometry.index.array, Uint32Array.from([...kept, ...removed]));
    setHigashiPlaceholderHidden(geometry, hidden, true);
    assert.equal(geometry.drawRange.count, kept.length);
    const renderHit = ray.intersectObject(mesh)[0];
    assert.ok(!renderHit || renderHit.distance > originalHit.distance);
    keepHigashiProxyRaycast(mesh, hidden);
    assert.equal(ray.intersectObject(mesh)[0]?.distance, originalHit.distance);
    assert.equal(geometry.drawRange.count, kept.length);
    setHigashiPlaceholderHidden(geometry, hidden, false);
    assert.equal(geometry.drawRange.count, original.length);
    assert.equal(createHash("sha256").update(raw).digest("hex"), tile.sha256);
    geometry.dispose();
    material.dispose();
  }
});

test("streamed station masks apply after load and restore when the replacement is turned off", async () => {
  const group = new THREE.Group();
  const streamer = createRegionStreamer(THREE, group, {
    fetchImpl: async url => {
      const pathname = new URL(url, "https://fixture.test").pathname;
      const tile = tiles.find(tile => pathname === "/region/" + tile.file);
      assert.ok(tile);
      const raw = Uint8Array.from(await readFile(new URL(tile.file, region)));
      return { ok: true, arrayBuffer: async () => raw.buffer };
    },
  });
  try {
    streamer.setManifest({ bounds: manifest.bounds, tiles });
    streamer.setHigashiReplacement(true);
    streamer.update({ x: 1031, z: -2876.8 }, "performance");
    const deadline = Date.now() + 3000;
    while (streamer.getState().loading > 0 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 2));
    }
    assert.equal(streamer.getState().resident, 2);
    assert.equal(streamer.getState().higashiMaskedTriangles, 246);
    const [a, b] = streamer.getMeshes();
    const indicesRendered = a.geometry.drawRange.count + b.geometry.drawRange.count;
    assert.equal(indicesRendered, a.geometry.index.count + b.geometry.index.count - 246 * 3);
    streamer.setHigashiReplacement(false);
    assert.equal(streamer.getState().higashiMaskedTriangles, 0);
    assert.equal(a.geometry.drawRange.count, a.geometry.index.count);
    assert.equal(b.geometry.drawRange.count, b.geometry.index.count);
    streamer.setHigashiReplacement(true);
    assert.equal(streamer.getState().higashiMaskedTriangles, 246);
  } finally {
    streamer.dispose();
  }
});
