import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, Raycaster, Scene, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createStationLandmark } from "../src/station-landmark.js";
import { createStationSurveyVisual } from "../src/station-survey.js";

const station = [95.92456, 16.5, 49.00273];

test("the shipped Blender model loads at the mapped station and plaza", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/city/manifest.json", import.meta.url)));
  const data = await readFile(new URL("../public/station/okazaki-station.glb", import.meta.url));
  assert.ok(data.byteLength <= 1.25 * 1024 * 1024, "station asset transfer budget");
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  const {scene: model} = await new GLTFLoader().parseAsync(buffer, "");
  const scene = new Scene();
  const landmark = createStationLandmark(scene, async () => model);
  await landmark.update(manifest.station, true);
  assert.equal(landmark.getState().clockVisible, true);
  assert.deepEqual(landmark.getState().position, manifest.station);
  const building = model.getObjectByName("StationArchitecture");
  assert.ok(building);
  assert.equal(building.userData.replacesPlateauStation, true);
  let triangles = 0, drawPrimitives = 0;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
    drawPrimitives += Array.isArray(mesh.material) ? mesh.geometry.groups.length : 1;
  });
  assert.ok(triangles <= 16000, "station triangle budget");
  assert.ok(drawPrimitives <= 12, "station draw budget");
  const architecture = new Box3().setFromObject(building);
  assert.ok(architecture.containsPoint(new Vector3(...manifest.station).add(new Vector3(0, 10.5, 0))),
    "station envelope must cover the existing PLATEAU concourse");
  const clock = new Box3().setFromObject(model.getObjectByName("EastPlazaClock"));
  const center = clock.getCenter(new Vector3());
  assert.ok(Math.hypot(center.x - 163, center.z + 4) < 1, "clock belongs on the east plaza island");
  assert.ok(Math.abs(clock.min.y - 16.57) < 0.2, "clock base meets the mapped terrain");
  assert.ok(clock.max.y - clock.min.y > 2);
  await landmark.update(manifest.station, false);
  assert.equal(model.visible, false);
});

test("the station loads once and honors photo style selected during loading", async () => {
  const scene = new Scene();
  const model = new Group().add(new Mesh());
  let requests = 0;
  let finish;
  const landmark = createStationLandmark(scene, () => {
    requests++;
    return new Promise(resolve => { finish = resolve; });
  });
  await landmark.update(station, false);
  assert.equal(requests, 0);
  const loading = landmark.update(station, true);
  await landmark.update(station, true);
  await landmark.update(station, false);
  finish(model);
  await loading;
  assert.deepEqual(landmark.getState(), {status: "ready", visible: false, meshes: 1, position: station, clockVisible: false});
  assert.equal(model.visible, false);
  await landmark.update(station, true);
  assert.equal(model.visible, true);
  assert.deepEqual(scene.children, [model]);
  assert.equal(requests, 1);
});

test("shared work on the clock's footprint takes precedence on load and removal", async () => {
  const clock = new Mesh(new BoxGeometry(2, 4, 1));
  clock.name = "EastPlazaClock";
  clock.position.set(20, 2, -15);
  const model = new Group().add(new Mesh(), clock);
  const landmark = createStationLandmark(new Scene(), async () => model);
  const overlapping = {bounds: {
    min: [station[0] + 19, 0, station[2] - 16],
    max: [station[0] + 21, 3, station[2] - 14],
  }};
  landmark.setWorks([overlapping]);
  await landmark.update(station, true);
  assert.equal(clock.visible, false);
  assert.equal(model.visible, true);
  landmark.setWorks([{bounds: {min: [5, 0, 5], max: [6, 3, 6]}}]);
  assert.equal(clock.visible, true);
  landmark.setWorks([overlapping]);
  assert.equal(clock.visible, false);
  landmark.setWorks([]);
  assert.equal(clock.visible, true);
});

test("an unavailable landmark preserves the city and can be loaded on a later selection", async () => {
  const scene = new Scene();
  const city = new Group();
  scene.add(city);
  let attempts = 0;
  const landmark = createStationLandmark(scene, async () => {
    if (++attempts === 1) throw new Error("asset unavailable");
    return new Group().add(new Mesh());
  });
  await landmark.update(station, true);
  assert.equal(landmark.getState().status, "unavailable");
  assert.deepEqual(scene.children, [city]);
  await landmark.update(station, false);
  await landmark.update(station, true);
  assert.equal(landmark.getState().visible, true);
  assert.equal(scene.children.length, 2);
});

test("only a loaded replacement model can hide the corresponding survey render", async () => {
  const model = new Group(), architecture = new Mesh();
  architecture.name = "StationArchitecture";
  architecture.userData.replacesPlateauStation = true;
  model.add(architecture);
  const changes = [];
  let finish;
  const landmark = createStationLandmark(new Scene(), () => new Promise(resolve => { finish = resolve; }),
    visible => changes.push(visible));
  const loading = landmark.update(station, true);
  assert.deepEqual(changes, []);
  await landmark.update(station, false);
  finish(model);
  await loading;
  assert.deepEqual(changes, []);
  await landmark.update(station, true);
  await landmark.update(station, true);
  await landmark.update(station, false);
  assert.deepEqual(changes, [true, false]);

  architecture.userData.replacesPlateauStation = false;
  const legacy = createStationLandmark(new Scene(), async () => model, visible => changes.push(visible));
  await legacy.update(station, true);
  assert.equal(legacy.getState().visible, true);
  assert.deepEqual(changes, [true, false]);
});

test("the detailed station hides only its four survey solids without changing ray hits", async () => {
  const file = await readFile(new URL("../public/city/mesh-1.bin", import.meta.url));
  const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(data, 0, 38220 * 3), 3));
  const original = new Uint32Array(data, 38220 * 32, 64476);
  geometry.setIndex(new BufferAttribute(original, 1));
  const survey = new Mesh(geometry);
  const ray = new Raycaster(new Vector3(station[0], 45, station[2]), new Vector3(0, -1, 0));
  const roof = ray.intersectObject(survey, false)[0];
  assert.ok(roof.point.y > 25);
  const visual = createStationSurveyVisual(survey);
  assert.ok(visual);
  visual.setVisible(true, true);

  const detail = survey.getObjectByName("station-survey-detail");
  const expected = [...original.subarray(0, 11288 * 3), ...original.subarray(11404 * 3, 17132 * 3),
    ...original.subarray(17160 * 3, 18056 * 3), ...original.subarray(18084 * 3, 20576 * 3),
    ...original.subarray(20708 * 3)];
  assert.deepEqual(detail.geometry.index.array, Uint32Array.from(expected));
  assert.equal(survey.material.visible, false);
  assert.equal(detail.visible, true);
  assert.equal(visual.getState().hiddenTriangles, 304);
  assert.equal(survey.geometry.index.array, original);
  assert.equal(detail.geometry.attributes.position, geometry.attributes.position);
  const detailedHit = ray.intersectObject(survey, false)[0];
  assert.equal(detailedHit.faceIndex, roof.faceIndex);
  assert.deepEqual(detailedHit.point, roof.point);

  visual.setVisible(false, true);
  assert.equal(survey.material.visible, true);
  assert.equal(detail.visible, false);
  assert.equal(visual.getState().hiddenTriangles, 0);
});
