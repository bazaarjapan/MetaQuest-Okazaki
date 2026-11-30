import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { refineHigashiTerrain } from "../src/higashi-terrain.js";
import { createSurfaceIndex, sampleSurfaceHeight } from "../src/placement.js";
import { terrainBoundaryLoops } from "../src/terrain-boundary.js";
import { applyDemHeight, decodeRegionMesh } from "../worker/regional-placement.mjs";

const region = new URL("../public/region/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("terrain.json", region), "utf8"));
const tile = manifest.tiles.find(item => item.id === "g-14-14434-6492");
const file = await readFile(new URL(tile.file, region));
const source = () => decodeRegionMesh(Uint8Array.from(file).buffer, tile);
const rim = mesh => terrainBoundaryLoops(mesh.positions, mesh.indices).map(loop => loop.map(point => point.join()).sort());

test("Rokusho refinement is bounded and preserves the verified template's rim", () => {
  const coarse = source();
  const refined = refineHigashiTerrain(tile, coarse);
  assert.equal(refineHigashiTerrain({ ...tile, sha256: "changed" }, coarse), null);
  assert.equal(refined.indices.length / 3, 3230);
  assert.deepEqual(refined.positions.slice(0, coarse.positions.length), coarse.positions);
  assert.deepEqual(refined.uv.slice(0, coarse.uv.length), coarse.uv);
  assert.deepEqual(rim(refined), rim(coarse));
});

test("live height interpolation retains nearby station and river grades and resolves local relief", async () => {
  const coarse = source();
  const refined = refineHigashiTerrain(tile, coarse);
  const ground = new Float64Array(256 * 256).fill(30);
  // A 3 m cut around the shrine is narrower than the original 125 m cell.
  for (let y = 113; y <= 119; y++) {
    for (let x = 169; x <= 175; x++) ground[y * 256 + x] = 27;
  }
  const dem = async () => ground;
  await applyDemHeight(coarse, tile, dem);
  await applyDemHeight(refined, tile, dem);
  const height = (mesh, x, z) => sampleSurfaceHeight(createSurfaceIndex(mesh.positions, mesh.indices), x, z);
  assert.equal(height(refined, 1031, -2877), height(coarse, 1031, -2877));
  assert.equal(height(refined, 880, -3142), height(coarse, 880, -3142));
  assert.equal(height(coarse, 1081, -2636), 30);
  assert.ok(height(refined, 1081, -2636) < 28);
});
