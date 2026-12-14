import test from "node:test";
import assert from "node:assert/strict";
import { parseSTL, parseSTLForImport, STL_LIMITS } from "../src/stl-model.js";
import { reduceSTL } from "../src/stl-reduction.js";

function denseSTL(n = 120) {
  const buffer = new ArrayBuffer(84 + 100 * n * n);
  const data = new DataView(buffer);
  data.setUint32(80, n * n * 2, true);
  const point = (x, y) => [x, y, 8 * Math.sin(x / n * Math.PI) * Math.sin(y / n * Math.PI)];
  let offset = 84;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    const a = point(x, y), b = point(x + 1, y), c = point(x + 1, y + 1), d = point(x, y + 1);
    for (const triangle of [[...a, ...b, ...c], [...a, ...c, ...d]]) {
      triangle.forEach((v, i) => data.setFloat32(offset + 12 + i * 4, v, true));
      offset += 50;
    }
  }
  return buffer;
}

test("only a local import may read a dense file and the reduced surface retains its extent", async () => {
  const original = denseSTL(), copy = original.slice(0);
  assert.throws(() => parseSTL(original), /triangles/);
  const model = parseSTLForImport(original);
  assert.equal(model.triangles, 28800);
  const bytes = await reduceSTL(model, () => true);
  const result = parseSTL(bytes);
  assert.ok(result.triangles <= STL_LIMITS.maxTriangles && result.triangles > 10000);
  assert.equal(bytes.byteLength, 84 + result.triangles * 50);
  assert.deepEqual(original, copy);
  for (const axis of [0, 1, 2]) {
    assert.ok(Math.abs(model.bounds.min[axis] - result.bounds.min[axis]) < 2);
    assert.ok(Math.abs(model.bounds.max[axis] - result.bounds.max[axis]) < 2);
  }
});

test("large ASCII inputs still require a complete and valid STL", async () => {
  const text = "solid a\n" + "facet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\n".repeat(20001) + "endsolid a";
  const bytes = new TextEncoder().encode(text);
  assert.throws(() => parseSTL(bytes), /triangles/);
  const output = await reduceSTL(parseSTLForImport(bytes), () => true);
  assert.equal(parseSTL(output).triangles, 1);
  assert.throws(() => parseSTLForImport(new TextEncoder().encode(text + "\ntrailing")), /trailing/);
});

test("dense import checks size, coordinates, normals and invalid faces before reduction", () => {
  const buffer = denseSTL(), data = new DataView(buffer);
  data.setFloat32(84, NaN, true);
  assert.throws(() => parseSTLForImport(buffer), /normal/);
  data.setFloat32(84, 0, true);
  data.setFloat32(96, Infinity, true);
  assert.throws(() => parseSTLForImport(buffer), /coordinates/);
  new Uint8Array(buffer, 96, 36).fill(0);
  assert.throws(() => parseSTLForImport(buffer), /degenerate/);
  assert.throws(() => parseSTLForImport(new ArrayBuffer(STL_LIMITS.maxBytes + 1)), /6 MiB/);
});

test("local reduction aborts if the classroom changes between passes", async () => {
  const model = parseSTLForImport(denseSTL());
  let calls = 0;
  assert.equal(await reduceSTL(model, () => ++calls < 2), null);
  assert.equal(calls, 2);
});
