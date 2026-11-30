// The regional template uses 125 m cells. Refine the few faces around the
// Rokusho Shrine approach before sampling the same live GSI raster as the rest
// of the region. These triangle ordinals identify the verified tile template.
const tileId = "g-14-14434-6492";
const templateHash = "e4b7bc64c749046f6abce40b23bdb231abd29b929c9971a960b9f49ffaf91a7f";
const approachFaces = [182, 183, 212, 213, 214, 215, 244, 245, 246, 247];
const divisions = 16;

export function refineHigashiTerrain(tile, terrain) {
  if (tile.id !== tileId || tile.sha256 !== templateHash ||
      tile.vertices !== 289 || tile.indices !== 1536) return null;

  const positions = Array.from(terrain.positions);
  const uvs = Array.from(terrain.uv);
  const source = terrain.indices;
  const approach = new Set(approachFaces);
  const splitEdges = new Map();
  const faces = [];

  function vertex(a, b, c, u, v) {
    const index = positions.length / 3;
    const w = 1 - u - v;
    for (let axis = 0; axis < 3; axis++) {
      positions.push(positions[a * 3 + axis] * w + positions[b * 3 + axis] * u + positions[c * 3 + axis] * v);
    }
    for (let axis = 0; axis < 2; axis++) {
      uvs.push(uvs[a * 2 + axis] * w + uvs[b * 2 + axis] * u + uvs[c * 2 + axis] * v);
    }
    return index;
  }

  const edgeKey = (a, b) => a < b ? a + ":" + b : b + ":" + a;
  for (const face of approach) {
    const corners = source.subarray(face * 3, face * 3 + 3);
    for (let i = 0; i < 3; i++) {
      const from = corners[i], to = corners[(i + 1) % 3];
      const a = Math.min(from, to), b = Math.max(from, to), key = edgeKey(a, b);
      if (splitEdges.has(key)) continue;
      const edge = [a];
      for (let step = 1; step < divisions; step++) edge.push(vertex(a, b, a, step / divisions, 0));
      edge.push(b);
      splitEdges.set(key, edge);
    }
  }

  function edge(a, b) {
    const row = splitEdges.get(edgeKey(a, b));
    if (!row) return [a, b];
    return a < b ? row : row.slice().reverse();
  }

  for (let face = 0; face < source.length / 3; face++) {
    const a = source[face * 3], b = source[face * 3 + 1], c = source[face * 3 + 2];
    const ab = edge(a, b), ac = edge(a, c), bc = edge(b, c);
    if (approach.has(face)) {
      const rows = [ab];
      for (let v = 1; v <= divisions; v++) {
        const last = divisions - v;
        const row = [ac[v]];
        for (let u = 1; u < last; u++) row.push(vertex(a, b, c, u / divisions, v / divisions));
        if (last > 0) row.push(bc[v]);
        rows.push(row);
      }
      for (let v = 0; v < divisions; v++) {
        const row = rows[v], next = rows[v + 1];
        for (let u = 0; u < next.length; u++) {
          faces.push(row[u], row[u + 1], next[u]);
          if (u + 1 < next.length) faces.push(row[u + 1], next[u + 1], next[u]);
        }
      }
      continue;
    }
    if (ab.length === 2 && ac.length === 2 && bc.length === 2) {
      faces.push(a, b, c);
      continue;
    }
    // Connect refined shared edges within their original neighbours. Their
    // unsplit edges and the tile perimeter retain the source vertices.
    const rim = [...ab.slice(0, -1), ...bc.slice(0, -1), ...ac.slice(1).reverse()];
    const center = vertex(a, b, c, 1 / 3, 1 / 3);
    for (let i = 0; i < rim.length; i++) faces.push(rim[i], rim[(i + 1) % rim.length], center);
  }

  return {
    positions: Float32Array.from(positions),
    uv: Float32Array.from(uvs),
    indices: Uint32Array.from(faces),
  };
}
