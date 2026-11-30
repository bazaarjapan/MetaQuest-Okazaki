import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { blendHigashiTerrain, refineHigashiTerrain } from "../src/higashi-terrain.js";
import { createSurfaceIndex, sampleSurfaceHeight } from "../src/placement.js";
import { terrainBoundaryLoops } from "../src/terrain-boundary.js";
import { applyDemHeight, decodeRegionMesh } from "../worker/regional-placement.mjs";

const region = new URL("../public/region/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("terrain.json", region), "utf8"));
const tile = manifest.tiles.find(item => item.id === "g-14-14434-6492");
const file = await readFile(new URL(tile.file, region));
const source = () => decodeRegionMesh(Uint8Array.from(file).buffer, tile);
const rim = mesh => terrainBoundaryLoops(mesh.positions, mesh.indices).map(loop => loop.map(point => point.join()).sort());

test("Higashi terrain refinement is bounded and preserves the verified template's rim", () => {
  const coarse = source();
  const refined = refineHigashiTerrain(tile, coarse);
  assert.equal(refineHigashiTerrain({ ...tile, sha256: "changed" }, coarse), null);
  assert.ok(refined.indices.length / 3 > tile.triangles && refined.indices.length / 3 <= 8300);
  assert.deepEqual(refined.positions.slice(0, coarse.positions.length), coarse.positions);
  assert.deepEqual(refined.uv.slice(0, coarse.uv.length), coarse.uv);
  assert.deepEqual(rim(refined), rim(coarse));
});

test("live height refinement follows the shrine approach and retains the grade outside its corridor", async () => {
  const coarse = source();
  const refined = refineHigashiTerrain(tile, coarse);
  const ground = new Float64Array(256 * 256).fill(30);
  // A 3 m cut around the shrine is narrower than the original 125 m cell.
  for (let y = 113; y <= 119; y++) {
    for (let x = 169; x <= 175; x++) ground[y * 256 + x] = 27;
  }
  // A second cut underneath a building well outside the path must retain its
  // original coarse grade even when the shared regional triangle is refined.
  for (let y = 121; y <= 128; y++) {
    for (let x = 161; x <= 167; x++) ground[y * 256 + x] = 17;
  }
  const dem = async () => ground;
  await applyDemHeight(coarse, tile, dem);
  await applyDemHeight(refined, tile, dem);
  const height = (mesh, x, z) => sampleSurfaceHeight(createSurfaceIndex(mesh.positions, mesh.indices), x, z);
  const shrineGrade = height(refined, 1081, -2636);
  assert.ok(shrineGrade < 28);
  assert.ok(height(refined, 1018.19, -2573.10) < 25);
  blendHigashiTerrain(refined);
  assert.ok(Math.abs(height(refined, 1031, -2877) - height(coarse, 1031, -2877)) < .0001);
  assert.equal(height(refined, 880, -3142), height(coarse, 880, -3142));
  assert.equal(height(coarse, 1081, -2636), 30);
  assert.equal(height(refined, 1081, -2636), shrineGrade);
  assert.ok(Math.abs(height(refined, 1018.19, -2573.10) - height(coarse, 1018.19, -2573.10)) < .0001);
});

test("surveyed hillside relief restores ground beneath buildings without lowering fallback grades", async () => {
  const coarse = source();
  const refined = refineHigashiTerrain(tile, coarse);
  const ground = new Float64Array(256 * 256).fill(30);
  const rasterPatch = (left, top, right, bottom, height) => {
    for (let y = top; y <= bottom; y++) ground.fill(height, y * 256 + left, y * 256 + right + 1);
  };
  // The two hills rise between the original mesh vertices. A neighbouring cut
  // on the western hillside should retain the established coarse grade.
  rasterPatch(134, 100, 142, 109, 52);
  rasterPatch(153, 123, 158, 131, 50);
  rasterPatch(129, 100, 132, 104, 19);
  const dem = async () => ground;
  await applyDemHeight(coarse, tile, dem);
  await applyDemHeight(refined, tile, dem);
  const fullDetail = createSurfaceIndex(refined.positions, refined.indices);
  const base = createSurfaceIndex(coarse.positions, coarse.indices);
  blendHigashiTerrain(refined);
  const hillside = createSurfaceIndex(refined.positions, refined.indices);

  const west = [814.512, -2734.479], ridge = [950.411, -2565.122];
  assert.ok(sampleSurfaceHeight(hillside, ...west) > 49);
  assert.ok(sampleSurfaceHeight(hillside, ...ridge) > 48);
  const shallowRoof = [794.512, -2719.759];
  assert.ok(sampleSurfaceHeight(fullDetail, ...shallowRoof) > 50);
  assert.ok(sampleSurfaceHeight(hillside, ...shallowRoof) < 49.5);

  const neighbouringCut = [765, -2745];
  assert.ok(sampleSurfaceHeight(fullDetail, ...neighbouringCut) < 22);
  for (const point of [neighbouringCut, [1018.19, -2573.10], [1031, -2877]]) {
    assert.ok(Math.abs(sampleSurfaceHeight(hillside, ...point) - sampleSurfaceHeight(base, ...point)) < .0001);
  }
});
