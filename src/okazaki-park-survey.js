import { createRegionSurvey } from "./region-survey.js";

// The plain 2020 Otemon shell. Its footprint is confirmed against GSI imagery.
const surveys = new Map([
  ["b-0--8", {
    sha256: "15cdb3726c3c33c4f0e77f960608a11072876169fe42af76b3666bf1550db1d9",
    indices: 41064,
    origin: [254.86232089996338, 69.45656394958496, -3751.23876953125],
    ranges: [[13108, 13120]],
  }],
]);

export const { supports: supportsParkReplacement, prepare: prepareParkPlaceholder } = createRegionSurvey(surveys);
