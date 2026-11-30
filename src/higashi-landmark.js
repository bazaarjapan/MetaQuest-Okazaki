import { higashiAsset } from "./higashi-asset.js";
import { createRegionalLandmark } from "./regional-landmark.js";

// World east/up/south in metres. Same origin as the regional PLATEAU tiles.
export const higashiPosition = Object.freeze([1031.03, 18.92, -2876.80]);
export const higashiBudget = Object.freeze({ bytes: 5 * 1024 * 1024, triangles: 48000, meshes: 18 });

export function createHigashiLandmark(scene, { load, onVisibility } = {}) {
  return createRegionalLandmark(scene, {
    asset: higashiAsset, budget: higashiBudget, name: "higashi-okazaki-landmark",
    position: higashiPosition, showDistance: 615, hideDistance: 830,
    validDimensions: ({ x, y, z }) => x > 190 && x < 650 && y > 25 && y < 70 && z > 95 && z < 440,
    load, onVisibility,
  });
}
