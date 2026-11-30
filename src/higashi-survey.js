import { createRegionSurvey } from "./region-survey.js";
export { keepSurveyProxyRaycast as keepHigashiProxyRaycast,
  setSurveyPlaceholderHidden as setHigashiPlaceholderHidden } from "./region-survey.js";

// Building triangle ordinals in the preserved 2020 PLATEAU survey.
const surveys = new Map([
  ["b-1--6", {
    sha256: "63ebf7f1e231f107cd76029a7503325747f3f9a58ed5e3619f2d511dc9105726",
    indices: 53514,
    origin: [762.7918395996094, 42.39422130584717, -2751.138671875],
    ranges: [
      [14182, 14222], // Demolished Oka Building
      [14517, 14535], // Platforms 1 and 2
      [15681, 15727], // Platforms 3 and 4 (west)
      [15767, 15777], // South plaza canopy (west)
      [17259, 17282], // SWING MALL site (west)
    ],
  }],
  ["b-2--6", {
    sha256: "1bd125958231c684879e39faeff1940b228cb0ebd32c318178a0f637fb79e0a1",
    indices: 40755,
    origin: [1242.0072021484375, 48.426846504211426, -2747.668701171875],
    ranges: [
      [11281, 11299], // Platforms 3 and 4 (east)
      [11335, 11341], // South plaza canopy (east)
      [11991, 12043], // East entrance and bridge concourse
      [12563, 12572], // SWING MALL site (east)
      [13048, 13072], // Platforms 1 and 2
    ],
  }],
]);

export const { matches: matchesHigashiTile, supports: supportsHigashiReplacement,
  prepare: prepareHigashiPlaceholder } = createRegionSurvey(surveys);
