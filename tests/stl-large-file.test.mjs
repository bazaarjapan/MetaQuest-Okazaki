import test from "node:test";
import assert from "node:assert/strict";
import { parseSTL, STL_LIMITS } from "../src/stl-model.js";
import { reduceSTL, streamingReducer } from "../src/stl-reduction.js";
import { convertLargeSTL } from "../src/stl-large-file.js";
import { nearbyCreations } from "../src/workshop-access.js";

function denseSTL(n = 260) {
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

function bounded(file) {
  const blob = new Blob([file]);
  return {
    size: blob.size,
    slice(start, end) {
      assert.ok(end - start <= 512 * 1024, "no full-file read");
      return blob.slice(start, end);
    },
  };
}

test("multi-block binary import reads the entire surface without a file or input triangle cap", async () => {
  const source = denseSTL();
  assert.ok(source.byteLength > STL_LIMITS.maxBytes);
  const progress = [];
  const result = parseSTL(await convertLargeSTL(bounded(source), () => true, n => progress.push(n)));
  assert.ok(result.triangles > 1000 && result.triangles <= STL_LIMITS.maxTriangles);
  assert.deepEqual(result.bounds.max.map(Math.round), [260, 260, 8]);
  assert.equal(progress.at(-1), 100);
  assert.ok(progress.length > 10);
  const broken = source.slice(0);
  new DataView(broken).setFloat32(broken.byteLength - 6, NaN, true);
  await assert.rejects(convertLargeSTL(bounded(broken), () => true), /coordinate/);
});

test("large ASCII preserves small models with CRLF and tokens split across reads, rejecting trailing input", async () => {
  const text = "solid a\r\n" + "\n".repeat(7 * 1024 * 1024 - 13)
    + "facet normal 0 0 1\r\nouter loop\r\nvertex 0 0 0\r\nvertex 1 0 0\r\nvertex 0 1 0\r\nendloop\r\nendfacet\r\nendsolid a";
  const result = parseSTL(await convertLargeSTL(bounded(text), () => true));
  assert.deepEqual([...result.positions], [0,0,0,1,0,0,0,1,0]);
  await assert.rejects(convertLargeSTL(bounded(text+"\nextra"), () => true), /trailing/);
});

test("a trailing duplicate after exactly 20,000 distinct faces does not coarsen either reducer", async () => {
  const {positions, bounds} = parseSTL(denseSTL(100));
  const all = new Float32Array(positions.length + 9);
  all.set(positions); all.set(positions.subarray(0,9), positions.length);
  const local = await reduceSTL({positions:all,bounds}, () => true);
  const streaming = streamingReducer(bounds, 20001);
  streaming.append(positions);
  streaming.append(positions.subarray(0,9));
  assert.equal(parseSTL(local).triangles, 20000);
  assert.equal(parseSTL(streaming.finish()).triangles, 20000);
});

test("changing classrooms during streaming stops conversion", async () => {
  let active = true;
  const result = await convertLargeSTL(bounded(denseSTL()), () => active, n => { if (n > 50) active = false; });
  assert.equal(result, null);
});

test("peer mesh budget follows the viewer while preserving all placements and own works", () => {
  const works = Array.from({ length: 15 }, (_,id) => ({
    ownerId: id ? "peer" : "self", id, triangles: 20000,
    bounds:{ min:[id * 10, 0, 0], max:[id * 10 + 3, 200, 5] },
  }));
  const nearby = x => nearbyCreations(works, "self", {x,z:0}, 200000).map(o=>o.id);
  assert.deepEqual(nearby(0), [0,1,2,3,4,5,6,7,8,9,10]);
  assert.deepEqual(nearby(150), [0,14,13,12,11,10,9,8,7,6,5]);
  assert.equal(works.length,15);
});
