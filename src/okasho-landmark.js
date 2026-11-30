import { okashoAsset } from "./okasho-asset.js";
import { createRegionalLandmark, loadRegionalModel } from "./regional-landmark.js";

// World east/up/south in metres, relative to the regional survey origin.
export const okashoPosition = Object.freeze([2098, 20.40, -2453]);
export const okashoBudget = Object.freeze({ bytes: 3 * 1024 * 1024, triangles: 28000, meshes: 12 });

async function loadOkashoModel() {
  const model = await loadRegionalModel(okashoAsset, okashoBudget);
  model.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.name !== "Okasho ground finishes") return;
    // The streamed near-field texture is depth-biased toward the camera.
    // Give these surveyed ground patches priority without lifting the surface.
    mesh.material.polygonOffset = true;
    mesh.material.polygonOffsetFactor = -2;
    mesh.material.polygonOffsetUnits = -2;
  });
  return model;
}

export function createOkashoLandmark(scene, { load = loadOkashoModel, onVisibility } = {}) {
  return createRegionalLandmark(scene, {
    asset: okashoAsset, budget: okashoBudget, name: "okazaki-commercial-high-school",
    position: okashoPosition, showDistance: 500, hideDistance: 660,
    validDimensions: ({ x, y, z }) => x > 90 && x < 330 && y > 10 && y < 70 && z > 90 && z < 330,
    load, onVisibility,
  });
}
