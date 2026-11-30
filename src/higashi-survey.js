// Building triangle ordinals in the preserved 2020 PLATEAU survey.
const surveys = new Map([
  ["b-1--6", {
    sha256: "63ebf7f1e231f107cd76029a7503325747f3f9a58ed5e3619f2d511dc9105726",
    indices: 53514,
    origin: [762.7918395996094, 42.39422130584717, -2751.138671875],
    ranges: [
      [14182, 14222], // Demolished Oka Building
      [14517, 14535], // Platforms 1 and 2
      [15681, 15727], // Platforms 3 and 4 (west)
      [15767, 15777], // South plaza canopy (west)
      [17259, 17282], // SWING MALL site (west)
    ],
  }],
  ["b-2--6", {
    sha256: "1bd125958231c684879e39faeff1940b228cb0ebd32c318178a0f637fb79e0a1",
    indices: 40755,
    origin: [1242.0072021484375, 48.426846504211426, -2747.668701171875],
    ranges: [
      [11281, 11299], // Platforms 3 and 4 (east)
      [11335, 11341], // South plaza canopy (east)
      [11991, 12043], // East entrance and bridge concourse
      [12563, 12572], // SWING MALL site (east)
      [13048, 13072], // Platforms 1 and 2
    ],
  }],
]);

export function matchesHigashiTile(tile) {
  const survey = surveys.get(tile?.id);
  return Boolean(survey && tile.type === "building" && tile.format === "region-building-v1" &&
    tile.sha256 === survey.sha256 && tile.indices === survey.indices && tile.scale === 0.02 &&
    tile.origin?.length === 3 && survey.origin.every((coordinate, i) => coordinate === tile.origin[i]));
}

export function supportsHigashiReplacement(tiles) {
  return Array.isArray(tiles) &&
    [...surveys.keys()].every(id => matchesHigashiTile(tiles.find(tile => tile?.id === id)));
}

export function prepareHigashiPlaceholder(geometry, tile) {
  const source = geometry.index;
  if (!matchesHigashiTile(tile) || source?.count !== tile.indices) return 0;
  const { ranges } = surveys.get(tile.id);
  const hiddenIndices = ranges.reduce((total, [start, end]) => total + (end - start) * 3, 0);
  // Keep every original triangle and move only the replaced parts to the end.
  // The draw range controls visibility without allocating when the view changes.
  const reordered = source.clone();
  let previous = 0, next = 0, tail = source.count - hiddenIndices;
  for (const [first, last] of ranges) {
    const start = first * 3, end = last * 3;
    reordered.array.set(source.array.subarray(previous, start), next);
    reordered.array.set(source.array.subarray(start, end), tail);
    next += start - previous;
    tail += end - start;
    previous = end;
  }
  reordered.array.set(source.array.subarray(previous), next);
  geometry.setIndex(reordered);
  return hiddenIndices;
}

export function setHigashiPlaceholderHidden(geometry, hiddenIndices, hidden) {
  geometry.setDrawRange(0, geometry.index.count - (hidden ? hiddenIndices : 0));
}

export function keepHigashiProxyRaycast(mesh, hiddenIndices) {
  const raycast = mesh.raycast;
  mesh.raycast = function (raycaster, intersections) {
    const { drawRange, index } = this.geometry;
    const count = drawRange.count;
    if (count !== index.count - hiddenIndices) return raycast.call(this, raycaster, intersections);
    // Retrieval and camera collision keep the unchanged surveyed solids.
    drawRange.count = index.count;
    try {
      return raycast.call(this, raycaster, intersections);
    } finally {
      drawRange.count = count;
    }
  };
}
