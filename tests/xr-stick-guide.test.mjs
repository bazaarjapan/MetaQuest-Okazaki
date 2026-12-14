import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createXRStickGuide } from "../src/xr-stick-guide.js";

function fixture() {
  const boxes = [], labels = [], circles = [];
  const ctx = {
    beginPath() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {}, strokeText() {},
    clearRect() { boxes.length = labels.length = circles.length = 0; },
    roundRect(...args) { boxes.push(args); },
    fillText(label) { labels.push(label); },
    arc(x, y, radius) { circles.push([x, y, radius]); },
  };
  const documentTarget = { createElement: () => ({ getContext: () => ctx }) };
  const camera = new THREE.PerspectiveCamera();
  const guide = createXRStickGuide(THREE, camera, { documentTarget });
  return { guide, mesh: camera.children[0], boxes, labels, circles };
}

const pad = (x, y) => ({ axes: [0, 0, x, y] });

test("guide draws two compact translucent cards below the gaze with an open central corridor", () => {
  const { guide, mesh, boxes, labels } = fixture();
  assert.equal(mesh.name, "xr-stick-guide");
  assert.equal(mesh.visible, false);
  assert.equal(mesh.material.transparent, true);
  assert.equal(mesh.material.depthTest, false);
  assert.equal(mesh.material.depthWrite, false);
  guide.update({ visible: true }, 0);
  const { size: [w, h], position: [, y, z], canvas: [canvasWidth], rects } = guide.getState();
  const belowCenter = Math.atan2(-y - h / 2, -z);
  const bottom = Math.atan2(-y + h / 2, -z);
  assert.ok(belowCenter > Math.PI / 14, "the top edge is more than 12° below gaze");
  assert.ok(bottom < Math.PI / 8, "the bottom edge is less than 22.5° below gaze");
  assert.ok((rects.right.x - (rects.left.x + rects.left.width)) / canvasWidth > .33);
  assert.ok(Math.atan2(w / 2, -z) < Math.PI / 6);
  assert.deepEqual(boxes, [[2, 2, 230, 96, 18], [488, 2, 230, 96, 18]]);
  assert.deepEqual(labels, ["左スティック", "上下で上昇・下降", "左右で旋回",
    "右スティック", "上下で前進・後退", "左右で横移動", "右コントローラーを確認"]);
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(.48, y, z).normalize());
  assert.deepEqual(ray.intersectObject(mesh), [], "the guide must not consume trigger target rays");
});

test("live stick dots, pause hint, and redraws respond only to visible inputs", () => {
  const { guide, mesh, labels, circles } = fixture();
  guide.update({ visible: true, free: false, right: pad(0, -.59) }, 0);
  let state = guide.getState();
  assert.deepEqual(state.input.left, { connected: false, axes: [0, 0] });
  assert.equal(state.input.right.connected, true);
  assert.ok(Math.abs(state.input.right.axes[1] + .5) < 1e-12);
  assert.ok(Math.abs(circles.at(-1)[1] - 42.5) < 1e-12, "up input shifts right dot upwards");
  assert.ok(labels.includes("右スティックで移動"));
  const initialRedraws = state.redraws;
  guide.update({ visible: true, free: false, right: pad(0, -.591) }, 100);
  assert.equal(guide.getState().redraws, initialRedraws, "subpixel drift does not trigger a texture upload");
  guide.update({ visible: true, free: true, left: pad(-.59, 0), right: pad(1, 0) }, 110);
  state = guide.getState();
  assert.ok(Math.abs(state.input.left.axes[0] + .5) < 1e-12);
  assert.equal(state.free, true);
  assert.equal(state.redraws, initialRedraws + 1);
  assert.ok(!labels.includes("右スティックで移動"));
  assert.ok(labels.includes("下で着地"));
  const movingRedraws = state.redraws;
  guide.update({ visible: true, free: true, right: pad(-1, 0) }, 120);
  assert.equal(guide.getState().redraws, movingRedraws, "changing axes does not exceed 15 Hz");
  guide.update({ visible: false, free: true, right: pad(-1, 0) }, 200);
  guide.update({ visible: false, right: pad(1, 0) }, 300);
  assert.equal(guide.getState().redraws, movingRedraws);
  assert.equal(mesh.visible, false);
  assert.equal(guide.getState().free, false);
  assert.deepEqual(guide.getState().input.right, { connected: false, axes: [0, 0] });
  guide.update({ visible: true, free: false, right: pad(0, 0) }, 301);
  assert.equal(guide.getState().redraws, movingRedraws + 1);
  assert.ok(labels.includes("右スティックで移動"));
  guide.update({ visible: true, free: true, groundMode: "walk", right: pad(0, 0) }, 400);
  assert.ok(labels.includes("上で飛行へ"));
  assert.ok(labels.includes("地上を歩行中"));
  guide.update({ visible: true, free: true, groundMessage: "地面を確認できません", right: pad(0, 0) }, 500);
  assert.ok(labels.includes("地面を確認できません"));
  guide.update({ visible: true, free: false, movementHint: "スティックで再開", right: pad(0,0) }, 600);
  assert.ok(labels.includes("スティックで再開"));
  assert.ok(!labels.includes("右スティックで移動"));
});
