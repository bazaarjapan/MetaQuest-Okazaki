export function createRegionSurvey(surveys) {
  function matches(tile) {
    const survey = surveys.get(tile?.id);
    return Boolean(survey && tile.type === "building" && tile.format === "region-building-v1" &&
      tile.sha256 === survey.sha256 && tile.indices === survey.indices && tile.scale === 0.02 &&
      tile.origin?.length === 3 && survey.origin.every((coordinate, i) => coordinate === tile.origin[i]));
  }

  function supports(tiles) {
    return Array.isArray(tiles) && [...surveys.keys()].every(id => matches(tiles.find(tile => tile?.id === id)));
  }

  function prepare(geometry, tile) {
    const source = geometry.index;
    if (!matches(tile) || source?.count !== tile.indices) return 0;
    const { ranges } = surveys.get(tile.id);
    const hiddenIndices = ranges.reduce((total, [start, end]) => total + (end - start) * 3, 0);
    // Keep every original triangle, moving the covered ranges to the end.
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

  return { matches, supports, prepare };
}

export function setSurveyPlaceholderHidden(geometry, hiddenIndices, hidden) {
  geometry.setDrawRange(0, geometry.index.count - (hidden ? hiddenIndices : 0));
}

export function keepSurveyProxyRaycast(mesh, hiddenIndices) {
  const raycast = mesh.raycast;
  mesh.raycast = function (raycaster, intersections) {
    const { drawRange, index } = this.geometry;
    const count = drawRange.count;
    if (count !== index.count - hiddenIndices) return raycast.call(this, raycaster, intersections);
    // Camera collision and placement picking still use the surveyed solids.
    drawRange.count = index.count;
    try {
      return raycast.call(this, raycaster, intersections);
    } finally {
      drawRange.count = count;
    }
  };
}
