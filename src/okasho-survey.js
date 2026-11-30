import { createRegionSurvey } from "./region-survey.js";

// Original PLATEAU campus shells, identified against the school's site plan
// and the GSI orthophoto. Ranges use the raw tile's triangle order.
const surveys = new Map([
  ["b-4--5", {
    sha256: "e41d74030d3a7a7657639afc09920f6165993a3d6a8f492b917702b06c2cab13",
    indices: 39897,
    origin: [2247.2808837890625, 37.41105842590332, -2249.3637084960938],
    ranges: [
      [2728, 2776], // No. 3 classroom wing
      [2788, 2864], [3032, 3044], // Gymnasium
      [3475, 3535], // Main building
      [4318, 4462], // No. 2 classroom wing
      [4869, 4901], // West wing
      [5097, 5125], [5377, 5389], // Gymnasium annexes
      [5634, 5658], // Martial arts hall
      [5790, 5802], // Main building annex
    ],
  }],
]);

export const { supports: supportsOkashoReplacement, prepare: prepareOkashoPlaceholder } = createRegionSurvey(surveys);
