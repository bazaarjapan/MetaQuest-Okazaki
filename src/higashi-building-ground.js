import { createBuildingGrounding } from "./survey-building-ground.js";

// Reviewed ordinary buildings on the north side of Higashi-Okazaki Station.
// The measurements compare the original shell with the rendered terrain and
// the GSI elevation raster. Triangle ranges use the original tile order.
const surveys = new Map([
  ["b-2--7", {
    sha256: "2be95bfbe47202eab10745331267b34db28c88af297a2cb584ab0455dbeeb09a",
    indices: 42660,
    origin: [1245.3123168945312, 42.04160022735596, -3252.4986572265625],
    drops: [
      [375, [216, 232]],
      [345, [2856, 2876]],
      [334, [3253, 3265]],
      [347, [4406, 4407]],
      [308, [6706, 6714]],
      [366, [8106, 8118]],
    ],
  }],
  ["b-2--6", {
    sha256: "1bd125958231c684879e39faeff1940b228cb0ebd32c318178a0f637fb79e0a1",
    indices: 40755,
    origin: [1242.0072021484375, 48.426846504211426, -2747.668701171875],
    drops: [
      [293, [9949, 9961]],
      [225, [10203, 10215]],
      [334, [10601, 10613]],
      [261, [10937, 10957]],
      [289, [10969, 10989]],
      [347, [11341, 11352]],
      [271, [11473, 11485]],
      [283, [11573, 11585]],
      [261, [11685, 11697]],
      [307, [11911, 11923]],
      [308, [12175, 12195]],
      [334, [12195, 12207]],
      [300, [12928, 12948]],
    ],
  }],
]);

// Footprint of b-1--6 faces 6672–6683, sampled on the refined GSI terrain.
// The uphill side already touches the slope. Only the exposed base needs a
// retaining face, keeping the original floor and windows at their elevation.
const hillsideFootprint = [
  [832.8519, -2743.5986, 47.8121],
  [834.3279, -2743.4787, 47.3129],
  [835.8038, -2743.3587, 46.8136],
  [837.2798, -2743.2387, 46.3144],
  [838.7558, -2743.1188, 45.8025],
  [840.2318, -2742.9988, 45.2773],
  [840.1158, -2741.5667, 45.9833],
  [839.9998, -2740.1347, 46.566],
  [839.8838, -2738.7027, 46.9896],
  [839.7678, -2737.2707, 47.4132],
  [839.6519, -2735.8386, 47.8368],
  [838.1719, -2735.9586, 48.4578],
  [836.6918, -2736.0787, 48.8221],
  [835.2118, -2736.1987, 49.161],
  [833.7318, -2736.3187, 49.4998],
  [832.2518, -2736.4387, 50.0259],
  [832.3718, -2737.8707, 49.7932],
  [832.4918, -2739.3027, 49.5606],
  [832.6119, -2740.7347, 49.328],
  [832.7319, -2742.1667, 48.5732],
];

surveys.set("b-1--6", {
  origin: [762.7918395996094, 42.39422130584717, -2751.138671875],
  indices: 53514,
  sha256: "63ebf7f1e231f107cd76029a7503325747f3f9a58ed5e3619f2d511dc9105726",
  footings: [[49.22, hillsideFootprint]],
});

export const { align: alignHigashiBuildings, footings: higashiFootingPositions } = createBuildingGrounding(surveys);
