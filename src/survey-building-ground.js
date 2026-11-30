// Apply a correction only to the surveyed file and its original triangle order.
export function createBuildingGrounding(surveys) {
  function matchingSurvey(tile) {
    const survey = surveys.get(tile.id);
    return survey && tile.type === "building" && tile.format === "region-building-v1" &&
      tile.sha256 === survey.sha256 && tile.indices === survey.indices && tile.scale === 0.02 &&
      survey.origin.every((coordinate, axis) => coordinate === tile.origin?.[axis]) ? survey : null;
  }

  function align(geometry, tile) {
    const survey = matchingSurvey(tile);
    if (!survey?.drops?.length) return 0;
    const index = geometry.index?.array;
    const position = geometry.attributes.position;
    if (index?.length !== survey.indices || position?.count !== tile.vertices) return 0;

    const faceDrops = new Int16Array(index.length / 3);
    let adjusted = 0;
    for (const [centimeters, ...ranges] of survey.drops) {
      for (const [start, end] of ranges) {
        faceDrops.fill(centimeters, start, end);
        adjusted += end - start;
      }
    }
    const vertexDrops = new Int16Array(position.count).fill(-1);
    for (let face = 0; face < faceDrops.length; face++) {
      for (let corner = 0; corner < 3; corner++) {
        const vertex = index[face * 3 + corner];
        const drop = faceDrops[face];
        // A shared vertex must never drag an unreviewed face down.
        if (vertexDrops[vertex] >= 0 && vertexDrops[vertex] !== drop) return 0;
        vertexDrops[vertex] = drop;
      }
    }
    for (let vertex = 0; vertex < vertexDrops.length; vertex++) {
      if (vertexDrops[vertex] > 0) position.array[vertex * 3 + 1] -= vertexDrops[vertex] / 100;
    }
    position.needsUpdate = true;
    geometry.computeBoundingSphere();
    return adjusted;
  }

  function footings(tile, { fallback = false } = {}) {
    const survey = matchingSurvey(tile);
    const rings = fallback ? survey?.fallbackFootings : survey?.footings;
    if (!rings?.length) return null;
    const positions = [];
    for (const [top, ring] of rings) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, az, groundA] = ring[i];
        const [bx, bz, groundB] = ring[(i + 1) % ring.length];
        const bottomA = Math.min(top, groundA - .12), bottomB = Math.min(top, groundB - .12);
        if (bottomB < top) positions.push(ax, top, az, bx, top, bz, bx, bottomB, bz);
        if (bottomA < top) positions.push(ax, top, az, bx, bottomB, bz, ax, bottomA, az);
      }
    }
    return positions.length ? Float32Array.from(positions) : null;
  }

  return { align, footings };
}
