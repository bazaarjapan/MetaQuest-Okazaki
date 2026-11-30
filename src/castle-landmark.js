import { castleAsset } from "./castle-asset.js";
import { castlePosition, castleYaw } from "./castle-site.js";
import { createRegionalLandmark, loadRegionalModel } from "./regional-landmark.js";

export const castleBudget = Object.freeze({ bytes: 4 * 1024 * 1024, triangles: 50000, meshes: 24 });

export function loadCastleModel(fetchImpl = fetch) {
  return loadRegionalModel(castleAsset, castleBudget, fetchImpl);
}

export function createCastleLandmark(scene, { load = loadCastleModel, onVisibility } = {}) {
  return createRegionalLandmark(scene, {
    asset: castleAsset, budget: castleBudget, name: "okazaki-castle-landmark",
    position: castlePosition, yaw: castleYaw, showDistance: 650, hideDistance: 850,
    validDimensions: dimensions => dimensions.toArray().every(value => Number.isFinite(value) && value > 10 && value < 70),
    load, onVisibility,
  });
}
