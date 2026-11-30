import { higashiAsset } from "./higashi-asset.js";
import { higashiTownAsset } from "./higashi-town-asset.js";
import { createRegionalLandmark } from "./regional-landmark.js";

// World east/up/south in metres. Same origin as the regional PLATEAU tiles.
export const higashiPosition = Object.freeze([1031.03, 18.92, -2876.80]);
export const higashiBudget = Object.freeze({ bytes: 5 * 1024 * 1024, triangles: 48000, meshes: 18 });
export const higashiTownBudget = Object.freeze({ bytes: 3 * 1024 * 1024, triangles: 28000, meshes: 12 });

export function createHigashiLandmark(scene, { load, onVisibility } = {}) {
  return createRegionalLandmark(scene, {
    asset: higashiAsset, budget: higashiBudget, name: "higashi-okazaki-landmark",
    position: higashiPosition, showDistance: 615, hideDistance: 830,
    validDimensions: ({ x, y, z }) => x > 190 && x < 650 && y > 25 && y < 70 && z > 95 && z < 440,
    load, onVisibility,
  });
}

export function createHigashiTownLandmark(scene, { load } = {}) {
  return createRegionalLandmark(scene, {
    asset: higashiTownAsset, budget: higashiTownBudget, name: "higashi-okazaki-streetscape",
    position: higashiPosition, showDistance: 565, hideDistance: 735,
    validDimensions: ({ x, y, z }) => x > 150 && x < 600 && y > 8 && y < 65 && z > 400 && z < 750,
    load,
  });
}
