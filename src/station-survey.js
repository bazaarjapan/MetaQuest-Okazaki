import { Box3, BufferAttribute, BufferGeometry, EdgesGeometry, Mesh, MeshBasicMaterial, Vector3 } from "three";

// The concourse, transfer deck, and two solid canopy envelopes from the
// PLATEAU 2020 mesh-1.bin survey. Indices are
// triangle ordinals. Facade preparation duplicates vertex attributes without
// changing their coordinates or triangle order.
const stationSolids = [
  { start: 11288, end: 11404, min: [144.3781, 16.5, 31.9664], max: [186.6181, 25.5278, 63.7464] },
  { start: 17132, end: 17160, min: [54.7381, 16.22, 13.6964], max: [60.6681, 19.22, 46.8164] },
  { start: 18056, end: 18084, min: [145.5181, 16.43, 45.4164], max: [152.2781, 19.43, 111.9164] },
  { start: 20576, end: 20708, min: [59.1581, 15.89, 23.6164], max: [143.9381, 26.9508, 71.7464] },
];

function stationSolidExtentsMatch(position, index) {
  const box = new Box3(), point = new Vector3();
  return stationSolids.every(({ start, end, min, max }) => {
    box.makeEmpty();
    for (let offset = start * 3; offset < end * 3; offset++) {
      box.expandByPoint(point.fromBufferAttribute(position, index[offset]));
    }
    return point.fromArray(min).distanceTo(box.min) < 0.01 &&
      point.fromArray(max).distanceTo(box.max) < 0.01;
  });
}

export function createStationSurveyVisual(source) {
  if (!source) return null;
  const original = source.geometry, index = original.index?.array;
  if (index?.length !== 64476 || !stationSolidExtentsMatch(original.attributes.position, index)) return null;

  const removed = stationSolids.reduce((count, solid) => count + solid.end - solid.start, 0);
  const filtered = new Uint32Array(index.length - removed * 3);
  let destination = 0, from = 0;
  for (const solid of stationSolids) {
    const before = index.subarray(from, solid.start * 3);
    filtered.set(before, destination);
    destination += before.length;
    from = solid.end * 3;
  }
  filtered.set(index.subarray(from), destination);

  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(original.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(new BufferAttribute(filtered, 1));
  geometry.boundingBox = original.boundingBox;
  geometry.boundingSphere = original.boundingSphere;

  const visibleMaterial = source.material;
  const surveyOnlyMaterial = new MeshBasicMaterial({ side: visibleMaterial.side, visible: false });
  surveyOnlyMaterial.userData = visibleMaterial.userData;
  const detail = new Mesh(geometry, visibleMaterial);
  detail.name = "station-survey-detail";
  detail.castShadow = source.castShadow;
  detail.receiveShadow = source.receiveShadow;
  detail.visible = false;

  const outline = source.getObjectByName("building-outline");
  const detailOutline = outline?.clone();
  if (detailOutline) {
    detailOutline.geometry = new EdgesGeometry(geometry, 35);
    detail.add(detailOutline);
  }
  source.add(detail);

  return {
    setVisible(visible, showOutlines) {
      // Hide only the original draw. Nonrecursive ray tests, placement indices
      // and the ground/road surface mask still read the full original mesh.
      source.material = visible ? surveyOnlyMaterial : visibleMaterial;
      detail.visible = visible;
      if (outline) {
        outline.visible = showOutlines && !visible;
        detailOutline.visible = showOutlines && visible;
      }
    },
    getState: () => ({ hiddenTriangles: detail.visible ? removed : 0 }),
  };
}
