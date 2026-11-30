import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const publicRoot = new URL("../public/", import.meta.url);
const regionRoot = new URL("region/", publicRoot);
const building = JSON.parse(await readFile(new URL("buildings.json", regionRoot), "utf8"));
const terrain = JSON.parse(await readFile(new URL("terrain.json", regionRoot), "utf8"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const limit = 25 * 1024 * 1024;
const expectedRegionFiles = new Set(["buildings.json", "terrain.json"]);

function finiteBounds(bounds, label) {
  assert.equal(bounds.length, 4, `${label} bounds must be [minX,minZ,maxX,maxZ]`);
  assert.ok(bounds.every(Number.isFinite), `${label} bounds are finite`);
  assert.ok(bounds[0] <= bounds[2] && bounds[1] <= bounds[3], `${label} bounds ordering`);
}
function safeName(name) {
  assert.equal(path.basename(name), name, "Asset filenames cannot escape public/region");
  assert.ok(!name.includes("..") && !name.includes("/") && !name.includes("\\"), "Unsafe asset name");
  expectedRegionFiles.add(name);
}
async function asset(name, bytes, sha256) {
  safeName(name);
  const file = await readFile(new URL(name, regionRoot));
  assert.equal(file.length, bytes, `${name}: byte size`);
  assert.ok(file.length > 0 && file.length < limit, `${name}: under 25 MiB per asset`);
  assert.equal(hash(file), sha256, `${name}: SHA256`);
  return file;
}

assert.equal(building.year, 2020);
assert.equal(building.sourceTiles, 454);
assert.equal(building.tiles.length, 770);
assert.match(building.sourceUrl, /^https:\/\/assets\.cms\.plateau\.reearth\.io\/.+\/tileset\.json$/);
assert.equal(building.heightCorrection.model, "GSIGEO2011");
assert.equal(building.heightCorrection.samples, 63);
assert.equal(building.sourceUniqueBuildings, 214053);
assert.ok(building.heightCorrection.calibration.length >= 12);
for (const sample of building.heightCorrection.calibration) {
  assert.ok([sample.originalHeight, sample.convertedHeight, sample.errorMeters].every(Number.isFinite));
  assert.ok(Math.abs(sample.errorMeters) < .2, "Original CityGML orthometric height calibration");
}
finiteBounds(building.bounds, "Building region");
const ids = new Set();
let buildingBytes = 0, buildingTriangles = 0, buildingVertices = 0;
let maxBuildingAssetBytes = 0, maxQuantizationErrorMeters = 0;
let minNormalLength = Infinity, maxNormalLength = 0;
for (const tile of building.tiles) {
  assert.ok(!ids.has(tile.id), `Duplicate tile ID: ${tile.id}`); ids.add(tile.id);
  assert.equal(tile.type, "building");
  assert.equal(tile.format, "region-building-v1");
  finiteBounds(tile.bounds, tile.id);
  assert.ok(Number.isInteger(tile.vertices) && tile.vertices > 0);
  assert.ok(Number.isInteger(tile.indices) && tile.indices > 0);
  assert.equal(tile.indices, tile.triangles * 3);
  assert.ok(tile.triangles <= building.maxTileTriangles && tile.triangles <= 100000);
  assert.ok(tile.origin.length === 3 && tile.origin.every(Number.isFinite));
  assert.ok(Number.isFinite(tile.scale) && tile.scale >= .02);
  assert.equal(tile.indexOffset, Math.ceil(tile.vertices * 9 / 4) * 4);
  assert.ok(Number.isFinite(tile.maxQuantizationErrorMeters));
  assert.ok(tile.maxQuantizationErrorMeters <= .011, "Maximum axis quantization error <= 1.1 cm");
  assert.ok(tile.maxQuantizationErrorMeters <= tile.scale / 2 + 1e-7);
  const bytes = await asset(tile.file, tile.bytes, tile.sha256);
  assert.equal(bytes.length, tile.indexOffset + tile.indices * 4);
  const position = new Int16Array(bytes.buffer, bytes.byteOffset, tile.vertices * 3);
  const normal = new Int8Array(bytes.buffer, bytes.byteOffset + tile.vertices * 6, tile.vertices * 3);
  const indices = new Uint32Array(bytes.buffer, bytes.byteOffset + tile.indexOffset, tile.indices);
  for (const index of indices) assert.ok(index < tile.vertices, `${tile.id}: in-range index`);
  for (let index = 0; index < tile.vertices; index++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = position[index * 3 + axis] * tile.scale + tile.origin[axis];
      assert.ok(Number.isFinite(value), "Finite reconstructed world coordinate");
      if (axis !== 1) {
        const b = axis === 0 ? 0 : 1;
        assert.ok(value >= tile.bounds[b] - .011 && value <= tile.bounds[b + 2] + .011, "Decoded vertex inside quantization-expanded bound");
      } else assert.ok(value >= tile.heightRange[0] - .011 && value <= tile.heightRange[1] + .011);
    }
    const length = Math.hypot(normal[index * 3], normal[index * 3 + 1], normal[index * 3 + 2]) / 127;
    assert.ok(length > .98 && length < 1.02, "Int8 normal remains unit length after normalized decoding");
    minNormalLength = Math.min(minNormalLength, length); maxNormalLength = Math.max(maxNormalLength, length);
  }
  buildingBytes += tile.bytes; buildingTriangles += tile.triangles; buildingVertices += tile.vertices;
  maxBuildingAssetBytes = Math.max(maxBuildingAssetBytes, tile.bytes);
  maxQuantizationErrorMeters = Math.max(maxQuantizationErrorMeters, tile.maxQuantizationErrorMeters);
}
assert.equal(buildingTriangles, building.totalTriangles);
assert.equal(building.sourceTriangles, buildingTriangles + building.coreExcluded.triangles);
assert.equal(building.maxQuantizationErrorMeters, maxQuantizationErrorMeters);

assert.equal(terrain.tiles.length, 154);
assert.equal(terrain.heightMode, "live-gsi-dem");
assert.equal(terrain.elevationDataPubliclyPackaged, false);
assert.equal(terrain.zoom, 14);
assert.equal(terrain.photoUpsampling, false);
assert.equal(terrain.privateSourceValidation.noDataPixels, 0);
assert.equal(terrain.privateSourceValidation.allFiniteSamplesPresent, true);
assert.deepEqual(terrain.geographicBounds, building.geographicBounds);
finiteBounds(terrain.bounds, "Terrain region");
let terrainBytes = 0, terrainTriangles = 0, photoBytes = 0;
for (const tile of terrain.tiles) {
  assert.ok(!ids.has(tile.id), `Duplicate tile ID: ${tile.id}`); ids.add(tile.id);
  assert.equal(tile.type, "terrain");
  assert.equal(tile.heightMode, "live-gsi-dem");
  assert.equal(tile.templateHeight, 0);
  assert.equal(tile.heightRange, null, "No baked DEM range should be disclosed as template elevation");
  assert.equal(tile.demUrl, `https://cyberjapandata.gsi.go.jp/xyz/dem_png/${tile.zoom}/${tile.x}/${tile.y}.png`);
  assert.equal(tile.zoom, 14);
  assert.equal(tile.indices, tile.triangles * 3);
  finiteBounds(tile.bounds, tile.id);
  const bytes = await asset(tile.file, tile.bytes, tile.sha256);
  assert.equal(bytes.length, tile.vertices * 32 + tile.indices * 4);
  const floats = new Float32Array(bytes.buffer, bytes.byteOffset, tile.vertices * 8);
  const indices = new Uint32Array(bytes.buffer, bytes.byteOffset + tile.vertices * 32, tile.indices);
  assert.ok(floats.every(Number.isFinite), `${tile.id}: all position/normal/UV finite`);
  for (let index = 0; index < tile.vertices; index++) assert.equal(floats[index * 3 + 1], 0, "Public terrain geometry is a flat template; DEM must be live-loaded");
  for (const index of indices) assert.ok(index < tile.vertices, `${tile.id}: in-range terrain index`);
  const imageBytes = await asset(tile.texture, tile.textureBytes, tile.textureSha256);
  const image = await sharp(imageBytes).metadata();
  assert.equal(image.format, "webp");
  assert.equal(image.width, tile.textureWidth); assert.equal(image.height, tile.textureHeight);
  assert.equal(image.width, 256); assert.equal(image.height, 256);
  const pixels = await sharp(imageBytes).raw().toBuffer();
  assert.equal(pixels.length, image.width * image.height * image.channels, "Fully decoded photo image");
  assert.ok(["seamlessphoto", "std"].includes(tile.imageryLayer));
  assert.match(tile.imagerySourceUrl, /^https:\/\/cyberjapandata\.gsi\.go\.jp\/xyz\/(seamlessphoto|std)\/14\/\d+\/\d+\.(jpg|png)$/);
  terrainBytes += tile.bytes; terrainTriangles += tile.triangles; photoBytes += tile.textureBytes;
}
assert.equal(terrainBytes, terrain.totalGeometryBytes);
assert.equal(terrainTriangles, terrain.totalTriangles);
assert.equal(photoBytes, terrain.totalTextureBytes);
const actualRegionFiles = await readdir(regionRoot);
assert.deepEqual(actualRegionFiles.sort(), [...expectedRegionFiles].sort(), "No stale/unreferenced region assets, private cache or raw source metadata");

// A public data audit prevents accidental copying of raw DEM pixels or official
// B3DM batch metadata when rebuilding or deploying. Require public PNGs to be
// either original imagery or the known, generated district weathering map.
const allowedPng = new Set(["city/Texture-000.png", "city/Texture-001.png", "station/district/surfaces.png"]);
const districtManifest = await readFile(new URL("station/district/manifest.json", publicRoot));
assert.equal(hash(districtManifest), "6706585aeaede4f2465b404aac998ff1a12d7aea8116abdc33a32e52b5c3ac72", "Unexpected station district manifest");
const district = JSON.parse(districtManifest);
const effects = await readFile(new URL("station/district/surfaces.png", publicRoot));
assert.equal(effects.length, district.surfaces.bytes);
assert.equal(hash(effects), district.surfaces.sha256);
assert.equal(effects.readUInt32BE(16), 256);
assert.equal(effects.readUInt32BE(20), 256);
const { facadeAtlas } = await import("../src/facade-material.js");
const facades = await readFile(new URL(`station/${facadeAtlas.file}`, publicRoot));
assert.equal(facades.length, facadeAtlas.bytes);
assert.equal(hash(facades), facadeAtlas.sha256);
const facadeImage = await sharp(facades).metadata();
assert.deepEqual([facadeImage.width, facadeImage.height, facadeImage.hasAlpha], [1024, 512, true]);
const authoredModels = new Map([
  ["station/okazaki-station.glb", "f6bed31cff740cae701d4a75d7600259fbb33a62eb93ffd6a02242272bea1256"],
]);
const { streetKitAsset, streetKitParts } = await import("../src/street-kit.js");
const streetKit = await readFile(new URL("station/street-kit.glb", publicRoot));
assert.equal(streetKit.length, streetKitAsset.bytes);
assert.equal(streetKit.toString("utf8", 0, 4), "glTF");
const kitManifest = JSON.parse(streetKit.toString("utf8", 20, 20 + streetKit.readUInt32LE(12)));
assert.ok(kitManifest.meshes.every(mesh => mesh.primitives.length === 1));
assert.deepEqual(kitManifest.meshes.map(mesh => mesh.name).sort(), [...streetKitParts].sort());
const kitTriangles = kitManifest.meshes.reduce((sum, mesh) => sum + kitManifest.accessors[mesh.primitives[0].indices].count / 3, 0);
assert.equal(kitTriangles, streetKitAsset.triangles);
assert.ok(kitTriangles <= 6000 && streetKit.length <= 640000 && !kitManifest.images?.length);
authoredModels.set("station/street-kit.glb", streetKitAsset.sha256);
const { castleAsset } = await import("../src/castle-asset.js");
const { castleBudget } = await import("../src/castle-landmark.js");
assert.equal(castleAsset.file, "okazaki-castle.glb");
const castle = await readFile(new URL(`station/${castleAsset.file}`, publicRoot));
assert.equal(castle.length, castleAsset.bytes);
assert.ok(castle.length <= castleBudget.bytes);
assert.equal(castle.toString("utf8", 0, 4), "glTF");
assert.equal(castle.readUInt32LE(4), 2);
assert.equal(castle.readUInt32LE(8), castle.length);
const castleJsonEnd = 20 + castle.readUInt32LE(12);
const castleModel = JSON.parse(castle.toString("utf8", 20, castleJsonEnd));
const castleNodes = castleModel.nodes.filter(node => node.mesh !== undefined);
assert.ok(castleNodes.length >= 1 && castleNodes.length <= castleBudget.meshes);
let castleTriangles = 0, castleDraws = 0;
for (const node of castleNodes) {
  for (const primitive of castleModel.meshes[node.mesh].primitives) {
    assert.equal(primitive.mode ?? 4, 4, "Castle uses triangle primitives");
    castleTriangles += castleModel.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3;
    castleDraws++;
  }
}
assert.ok(Number.isInteger(castleTriangles) && castleTriangles > 0 && castleTriangles <= castleBudget.triangles);
assert.ok(castleDraws <= castleBudget.meshes, "Castle material drawing stays within budget");
assert.equal(castleTriangles, castleAsset.triangles);
assert.ok(castleModel.buffers.every(buffer => buffer.uri === undefined), "Castle buffers stay inside the GLB");
assert.ok((castleModel.images ?? []).every(image => image.uri === undefined && Number.isInteger(image.bufferView)),
  "Castle textures stay inside the GLB");
let castleDecodedBytes = 0;
for (const image of castleModel.images ?? []) {
  const view = castleModel.bufferViews[image.bufferView], offset = castleJsonEnd + 8 + (view.byteOffset ?? 0);
  assert.equal(view.buffer, 0);
  assert.ok(offset + view.byteLength <= castle.length);
  const { width, height } = await sharp(castle.subarray(offset, offset + view.byteLength)).metadata();
  assert.ok(width > 0 && height > 0 && width <= 2048 && height <= 2048);
  castleDecodedBytes += Math.ceil(width * height * 16 / 3); // RGBA8 with mipmaps
}
assert.ok(castleDecodedBytes <= 16 * 1024 * 1024, "Castle textures stay within the decoded memory budget");
authoredModels.set(`station/${castleAsset.file}`, castleAsset.sha256);
async function auditVertexLandmark(asset, budget) {
  assert.match(asset.file, /^[a-z0-9-]+\.glb$/);
  const bytes = await readFile(new URL(`station/${asset.file}`, publicRoot));
  assert.equal(bytes.length, asset.bytes);
  assert.ok(bytes.length <= budget.bytes);
  assert.equal(bytes.toString("utf8", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const model = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  const primitives = model.nodes.flatMap(node =>
    node.mesh === undefined ? [] : model.meshes[node.mesh].primitives);
  let triangles = 0;
  for (const primitive of primitives) {
    assert.ok(primitive.mode === undefined || primitive.mode === 4);
    triangles += model.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3;
  }
  assert.equal(triangles, asset.triangles);
  assert.ok(triangles > 0 && triangles <= budget.triangles);
  assert.ok(primitives.length > 0 && primitives.length <= budget.meshes);
  assert.ok(model.buffers.every(buffer => buffer.uri === undefined));
  assert.equal(model.images?.length ?? 0, 0, "Vertex-colored landmarks do not use photo textures");
  authoredModels.set(`station/${asset.file}`, asset.sha256);
  return { bytes: bytes.length, triangles, draws: primitives.length };
}
const { higashiAsset } = await import("../src/higashi-asset.js");
const { higashiTownAsset } = await import("../src/higashi-town-asset.js");
const { higashiBudget, higashiTownBudget } = await import("../src/higashi-landmark.js");
const { okashoAsset } = await import("../src/okasho-asset.js");
const { okashoBudget } = await import("../src/okasho-landmark.js");
const { okazakiParkAsset } = await import("../src/okazaki-park-asset.js");
const { okazakiParkBudget } = await import("../src/okazaki-park-landmark.js");
assert.equal(higashiAsset.file, "higashi-okazaki.glb");
assert.equal(higashiTownAsset.file, "higashi-town.glb");
assert.equal(okashoAsset.file, "okasho.glb");
assert.equal(okazakiParkAsset.file, "okazaki-park.glb");
const higashi = await auditVertexLandmark(higashiAsset, higashiBudget);
const higashiTown = await auditVertexLandmark(higashiTownAsset, higashiTownBudget);
const okasho = await auditVertexLandmark(okashoAsset, okashoBudget);
const okazakiPark = await auditVertexLandmark(okazakiParkAsset, okazakiParkBudget);
for (const cell of district.tiles) {
  assert.match(cell.file, /^r[0-7]-c[0-7]\.glb$/);
  authoredModels.set("station/district/" + cell.file, cell.sha256);
}
assert.equal(authoredModels.size, 71, "Seven authored regional/station models and 64 district cells");
let publicFiles = 0;
async function auditPublic(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = `${prefix}${entry.name}`, target = new URL(entry.name + (entry.isDirectory() ? "/" : ""), directory);
    assert.ok(!/(?:^|\/)\.(?:cache|git)(?:\/|$)/i.test(relative), "Private cache directories must not be public");
    assert.ok(!/(?:^|\/)(?:dem(?:_png|10b)?|batch(?:table|metadata)?|geoid)(?:[\/.\-_]|$)/i.test(relative), "Raw elevation/batch artifacts must not be public");
    if (entry.isDirectory()) { await auditPublic(target, relative + "/"); continue; }
    assert.ok(!entry.isSymbolicLink(), "No symlink escape in public asset tree");
    if (authoredModels.has(relative)) {
      assert.equal(hash(await readFile(target)), authoredModels.get(relative), `Unexpected Blender model: ${relative}`);
      authoredModels.delete(relative);
    } else {
      assert.ok(!/\.(?:zip|gml|b3dm|glb|terrain|dem|partial)$/i.test(relative), "Raw CityGML/B3DM/DEM source must not be public");
    }
    if (/\.png$/i.test(relative)) assert.ok(allowedPng.has(relative), `Unexpected public PNG could contain DEM: ${relative}`);
    assert.ok((await stat(target)).size < limit, `Asset under 25 MiB: ${relative}`);
    if (/\.json$/i.test(relative)) {
      const json = JSON.parse(await readFile(target, "utf8"));
      const auditObject = value => {
        if (!value || typeof value !== "object") return;
        for (const [key, child] of Object.entries(value)) {
          assert.ok(!/^(?:BATCH_LENGTH|_BATCHID|batchTable|batchJson|batchBinary|featureTable|featureTableBinary)$/i.test(key), `Raw batch metadata key forbidden in ${relative}: ${key}`);
          auditObject(child);
        }
      };
      auditObject(json);
    }
    publicFiles++;
  }
}
await auditPublic(publicRoot);
assert.equal(authoredModels.size, 0, "All reviewed Blender models must be present");
console.log(JSON.stringify({
  ok: true,
  building: { tiles: building.tiles.length, triangles: buildingTriangles, vertices: buildingVertices, bytes: buildingBytes, maxAssetBytes: maxBuildingAssetBytes, maxQuantizationErrorMeters, normalizedNormalLength: [minNormalLength, maxNormalLength] },
  terrain: { tiles: terrain.tiles.length, triangles: terrainTriangles, geometryBytes: terrainBytes, photoBytes, publicTemplateY: 0, heightMode: terrain.heightMode, publiclyPackagedDem: false },
  castle: { bytes: castle.length, triangles: castleTriangles, draws: castleDraws, decodedTextureBytes: castleDecodedBytes },
  higashi,
  higashiTown,
  okasho,
  okazakiPark,
  publicFiles,
  auditedPublicRoot: fileURLToPath(publicRoot),
}));
