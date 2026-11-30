import { okashoAsset } from "./okasho-asset.js";
import { createRegionalLandmark } from "./regional-landmark.js";

// World east/up/south in metres, relative to the regional survey origin.
export const okashoPosition = Object.freeze([2098, 20.40, -2453]);
export const okashoBudget = Object.freeze({ bytes: 3 * 1024 * 1024, triangles: 28000, meshes: 12 });

export function createOkashoLandmark(scene, { load, onVisibility } = {}) {
  return createRegionalLandmark(scene, {
    asset: okashoAsset, budget: okashoBudget, name: "okazaki-commercial-high-school",
    position: okashoPosition, showDistance: 500, hideDistance: 660,
    validDimensions: ({ x, y, z }) => x > 90 && x < 330 && y > 10 && y < 70 && z > 90 && z < 330,
    load, onVisibility,
  });
}
