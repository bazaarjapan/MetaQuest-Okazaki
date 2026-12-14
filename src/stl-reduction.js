import { parseSTL, STL_LIMITS } from "./stl-model.js";

// A grid only retains vertices of accepted faces. Even a file full of tiny,
// disconnected or collapsed faces cannot grow either Map beyond the output.
function createGrid({ min, max }, steps) {
  const span = max.map((value, i) => value - min[i]);
  const longest = Math.max(...span);
  const scale = span.map(size => size ? Math.max(4 / size, steps / longest) : 0);
  const stride = Math.max(4, steps) + 1, vertices = new Map(), faces = new Set();
  // One scratch face lets us reject a duplicate or a collapsed triangle
  // before deciding whether the grid actually needs to become coarser.
  const points = new Float32Array(9 * (STL_LIMITS.maxTriangles + 1));
  let count = 0;
  function key(p, i) {
    const x = Math.floor((p[i] - min[0]) * scale[0]);
    const y = Math.floor((p[i + 1] - min[1]) * scale[1]);
    const z = Math.floor((p[i + 2] - min[2]) * scale[2]);
    return (x * stride + y) * stride + z;
  }
  function copy(p, i, cell) {
    const at = count * 9 + i % 9;
    const id = vertices.get(cell);
    for (let k = 0; k < 3; k++) points[at+k] = id === undefined ? p[i+k] : points[id+k];
  }
  function add(p, i) {
    // A large text file can contain few faces. In that case preserve them all.
    if (!steps) {
      if (count === STL_LIMITS.maxTriangles) throw cannotReduce();
      points.set(p.subarray(i, i + 9), count++ * 9);
      return true;
    }
    const a = key(p, i), b = key(p, i + 3), c = key(p, i + 6);
    if (a === b || b === c || c === a) return true;
    const low = Math.min(a,b,c), high = Math.max(a,b,c);
    const face = `${low},${a+b+c-low-high},${high}`;
    if (faces.has(face)) return true;
    copy(p, i, a); copy(p, i+3, b); copy(p, i+6, c);
    const j = count * 9;
    if (!normal(points, j)) return true;
    if (count === STL_LIMITS.maxTriangles) return false;
    faces.add(face);
    vertices.set(a,j); vertices.set(b,j+3); vertices.set(c,j+6);
    count++;
    return true;
  }
  return { add, positions: () => points.subarray(0, count * 9) };
}

function normal(p, i) {
  const ax = p[i+3]-p[i], ay = p[i+4]-p[i+1], az = p[i+5]-p[i+2];
  const bx = p[i+6]-p[i], by = p[i+7]-p[i+1], bz = p[i+8]-p[i+2];
  const nx = ay*bz-az*by, ny = az*bx-ax*bz, nz = ax*by-ay*bx;
  const length = Math.hypot(nx,ny,nz);
  return length ? [nx/length,ny/length,nz/length] : null;
}

function encode(p, { min, max }) {
  if (!p.length) throw cannotReduce();
  const out = new DataView(new ArrayBuffer(84 + 50 * p.length / 9));
  out.setUint32(80, p.length / 9, true);
  for (let i = 0; i < p.length; i += 9) {
    const start = 84 + 50 * (i / 9), n = normal(p, i);
    for (let k = 0; k < 3; k++) out.setFloat32(start + k * 4, n[k], true);
    for (let k = 0; k < 9; k++) out.setFloat32(start + 12 + k * 4, p[i+k], true);
  }
  const { bounds } = parseSTL(out.buffer);
  if (max.some((v,i) => bounds.max[i] - bounds.min[i] < (v - min[i]) * .8)) throw cannotReduce();
  return out.buffer;
}

function cannotReduce() {
  return new Error("形を保ったまま軽量化できませんでした。CADで形状を簡略化してください。");
}

export async function reduceSTL(model, stillActive) {
  for (let steps = 256; steps >= 16; steps = Math.floor(steps * .8)) {
    await new Promise(resolve => setTimeout(resolve, 0));
    if (!stillActive()) return null;
    const grid = createGrid(model.bounds, steps);
    let i = 0;
    while (i < model.positions.length && grid.add(model.positions, i)) i += 9;
    if (i === model.positions.length) return encode(grid.positions(), model.bounds);
  }
  throw cannotReduce();
}

// On overflow replay the retained faces into coarser cells. A large source
// needs only two sequential reads, one for bounds and one for this reducer.
export function streamingReducer(bounds, triangles) {
  let steps = triangles > STL_LIMITS.maxTriangles ? 192 : 0;
  let grid = createGrid(bounds, steps);
  return {
    append(p) {
      for (let i = 0; i < p.length; i += 9) {
        while (!grid.add(p, i)) {
          if (steps <= 3) throw cannotReduce();
          const kept = grid.positions();
          steps /= 2;
          grid = createGrid(bounds, steps);
          for (let j = 0; j < kept.length; j += 9) grid.add(kept, j);
        }
      }
    },
    finish: () => encode(grid.positions(), bounds),
  };
}
