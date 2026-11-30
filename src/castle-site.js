// Keep centre and plan rotation in the same east/up/south frame as the city.
// The streamed GSI ground under the footprint ranges from 19.41 to 19.96 m.
export const castlePosition = Object.freeze([233.92, 19.4, -3358.62]);
export const castleYaw = -0.0145;

// The 2020 PLATEAU tile has one continuous extruded component for the
// keep and attached wings. Its triangle order is preserved by the facade worker.
const tileId = "b-0--7";
const tileHash = "e4fd50b224333053eaa52b0534b472dae6cb8a027fbf243fac8e916f4bf92238";
const first = 867 * 3;
const end = 927 * 3;
export const castlePlaceholderIndices = end - first;
export const matchesCastleTile = tile => tile.id === tileId && tile.sha256 === tileHash && tile.indices === 21150;

export function prepareCastlePlaceholder(geometry, tile) {
  const source = geometry.index;
  if (!matchesCastleTile(tile) || source?.count !== tile.indices) return false;
  // Put only this component at the tail. Draw ranges then switch the visible
  // representation without copying indices when crossing the view boundary.
  const reordered = source.clone();
  reordered.array.set(source.array.subarray(end), first);
  reordered.array.set(source.array.subarray(first, end), source.count - castlePlaceholderIndices);
  geometry.setIndex(reordered);
  return true;
}

export function setCastlePlaceholderHidden(geometry, hidden) {
  geometry.setDrawRange(0, geometry.index.count - (hidden ? castlePlaceholderIndices : 0));
}

export function keepCastleProxyRaycast(mesh) {
  const raycast = mesh.raycast;
  mesh.raycast = function (raycaster, intersections) {
    const { drawRange, index } = this.geometry;
    const count = drawRange.count;
    if (count !== index.count - castlePlaceholderIndices) return raycast.call(this, raycaster, intersections);
    // Existing camera and retrieval rays use the low-poly building proxy.
    // Restore the rendering range as soon as the synchronous raycast ends.
    drawRange.count = index.count;
    try {
      return raycast.call(this, raycaster, intersections);
    } finally {
      drawRange.count = count;
    }
  };
}
