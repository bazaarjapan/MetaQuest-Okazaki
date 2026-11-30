import { castlePosition } from "./castle-site.js";
import { okazakiParkAsset } from "./okazaki-park-asset.js";
import { createRegionalLandmark } from "./regional-landmark.js";

export const okazakiParkBudget = Object.freeze({ bytes: 3 * 1024 * 1024, triangles: 27000, meshes: 8 });

export function createOkazakiParkLandmark(scene, { load, onVisibility } = {}) {
  return createRegionalLandmark(scene, {
    asset: okazakiParkAsset, budget: okazakiParkBudget, name: "okazaki-castle-park",
    position: castlePosition, showDistance: 470, hideDistance: 630,
    validDimensions: ({ x, y, z }) => x > 145 && x < 240 && y > 13 && y < 26 && z > 320 && z < 410,
    load, onVisibility,
  });
}
