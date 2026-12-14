import { parseSTL, STL_LIMITS } from "./stl-model.js";

// Weld vertices in the same grid cell to an original vertex. Always process
// the whole surface at a given resolution or discard that attempt entirely.
function cluster({ positions: p, bounds: { min, max } }, steps) {
  const span = max.map((value, i) => value - min[i]);
  const longest = Math.max(...span);
  // Keep separate layers even on very thin models.
  const scale = span.map(size => size ? Math.max(4, Math.round(steps * size / longest)) / size : 0);
  const stride = steps + 1, vertices = new Map(), faces = new Set();
  function vertex(i) {
    const x = Math.round((p[i] - min[0]) * scale[0]);
    const y = Math.round((p[i + 1] - min[1]) * scale[1]);
    const z = Math.round((p[i + 2] - min[2]) * scale[2]);
    const key = (x * stride + y) * stride + z;
    if (!vertices.has(key)) vertices.set(key, i);
    return vertices.get(key);
  }

  const out = new DataView(new ArrayBuffer(84 + 50 * STL_LIMITS.maxTriangles));
  for (let i = 0; i < p.length; i += 9) {
    const a = vertex(i), b = vertex(i + 3), c = vertex(i + 6);
    if (a === b || b === c || c === a) continue;
    const ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2];
    const bx = p[c] - p[a], by = p[c + 1] - p[a + 1], bz = p[c + 2] - p[a + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const length = Math.hypot(nx, ny, nz);
    if (!length) continue;
    const low = Math.min(a,b,c), high = Math.max(a,b,c);
    const face = `${low},${a+b+c-low-high},${high}`;
    if (faces.has(face)) continue;
    if (faces.size === STL_LIMITS.maxTriangles) return null;
    const start = 84 + 50 * faces.size;
    faces.add(face);
    out.setFloat32(start, nx / length, true);
    out.setFloat32(start + 4, ny / length, true);
    out.setFloat32(start + 8, nz / length, true);
    let pos = start + 12;
    for (const index of [a, b, c]) for (let axis = 0; axis < 3; axis++) {
      out.setFloat32(pos, p[index + axis], true);
      pos += 4;
    }
  }
  if (!faces.size) return null;
  out.setUint32(80, faces.size, true);
  const result = out.buffer.slice(0, 84 + 50 * faces.size);
  const { bounds } = parseSTL(result);
  // Don't save a collapsed model or one missing a distant component.
  return span.every((size, i) => bounds.max[i] - bounds.min[i] >= size * .8) ? result : null;
}

export async function reduceSTL(model, stillActive) {
  for (let steps = 256; steps >= 16; steps = Math.floor(steps * .8)) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (!stillActive()) return null;
    const buffer = cluster(model, steps);
    if (buffer) return buffer;
  }
  throw new Error("形を保ったまま軽量化できませんでした。CADで三角形を20,000枚以下に減らしてください。");
}
