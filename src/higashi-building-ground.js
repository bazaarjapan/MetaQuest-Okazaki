// Reviewed ordinary buildings on the north side of Higashi-Okazaki Station.
// The measurements compare the original shell with the rendered terrain and
// the GSI elevation raster. Triangle ranges use the original tile order.
const surveys = new Map([
  ["b-2--7", {
    sha256: "2be95bfbe47202eab10745331267b34db28c88af297a2cb584ab0455dbeeb09a",
    indices: 42660,
    origin: [1245.3123168945312, 42.04160022735596, -3252.4986572265625],
    drops: [
      [375, [216, 232]],
      [345, [2856, 2876]],
      [334, [3253, 3265]],
      [347, [4406, 4407]],
      [308, [6706, 6714]],
      [366, [8106, 8118]],
    ],
  }],
  ["b-2--6", {
    sha256: "1bd125958231c684879e39faeff1940b228cb0ebd32c318178a0f637fb79e0a1",
    indices: 40755,
    origin: [1242.0072021484375, 48.426846504211426, -2747.668701171875],
    drops: [
      [293, [9949, 9961]],
      [225, [10203, 10215]],
      [334, [10601, 10613]],
      [261, [10937, 10957]],
      [289, [10969, 10989]],
      [347, [11341, 11352]],
      [271, [11473, 11485]],
      [283, [11573, 11585]],
      [261, [11685, 11697]],
      [307, [11911, 11923]],
      [308, [12175, 12195]],
      [334, [12195, 12207]],
      [300, [12928, 12948]],
    ],
  }],
]);

export function alignHigashiBuildings(geometry, tile) {
  const survey = surveys.get(tile.id);
  if (!survey || tile.type !== "building" || tile.format !== "region-building-v1" ||
      tile.sha256 !== survey.sha256 || tile.indices !== survey.indices || tile.scale !== 0.02 ||
      survey.origin.some((coordinate, axis) => coordinate !== tile.origin?.[axis])) return 0;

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
      // A shared vertex must never drag a neighboring unreviewed face down.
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
