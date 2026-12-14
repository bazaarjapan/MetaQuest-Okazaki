import { stickAxes } from "./motion.js";

const position = [0, -.52, -1.65];
const size = [1.48, .205];
const canvasSize = [720, 100];
const refreshInterval = 1000 / 15;
const cards = {
  left: {
    rect: { x: 2, y: 2, width: 230, height: 96 },
    accent: "#79e4f2", title: "左スティック", vertical: "上下で上昇・下降", horizontal: "左右で旋回",
  },
  right: {
    rect: { x: 488, y: 2, width: 230, height: 96 },
    accent: "#ffcc86", title: "右スティック", vertical: "上下で前進・後退", horizontal: "左右で横移動",
  },
};

const sample = gamepad => ({ connected: Boolean(gamepad), axes: stickAxes(gamepad) });

function circle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
}

function drawCard(ctx, card, input, hint, verticalLabel = card.vertical) {
  const { x, y, width, height } = card.rect;
  const accent = input.connected ? card.accent : "#acc1ca";
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 18);
  ctx.fillStyle = "rgba(8, 20, 35, .43)";
  ctx.fill();
  ctx.strokeStyle = "rgba(225, 245, 255, .37)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const padX = x + 38, padY = y + height / 2;
  circle(ctx, padX, padY, 22);
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(padX - 15, padY);
  ctx.lineTo(padX + 15, padY);
  ctx.moveTo(padX, padY - 15);
  ctx.lineTo(padX, padY + 15);
  ctx.strokeStyle = "rgba(225, 245, 255, .45)";
  ctx.stroke();
  const [horizontal, vertical] = input.axes;
  const radius = 15 / Math.max(1, Math.hypot(horizontal, vertical));
  circle(ctx, padX + horizontal * radius, padY + vertical * radius, 5.5);
  ctx.fillStyle = accent;
  ctx.fill();

  const textX = x + 73;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(4, 11, 21, .96)";
  ctx.lineWidth = 2.5;
  ctx.font = '700 18px system-ui, "Noto Sans JP", sans-serif';
  ctx.strokeText(card.title, textX, y + 17);
  ctx.fillText(card.title, textX, y + 17);
  ctx.font = '600 16px system-ui, "Noto Sans JP", sans-serif';
  ctx.fillStyle = "#f3faff";
  const firstLine = y + (hint ? 39 : 44);
  ctx.strokeText(verticalLabel, textX, firstLine);
  ctx.fillText(verticalLabel, textX, firstLine);
  ctx.strokeText(card.horizontal, textX, firstLine + 21);
  ctx.fillText(card.horizontal, textX, firstLine + 21);
  if (hint) {
    ctx.fillStyle = accent;
    ctx.font = '600 13px system-ui, "Noto Sans JP", sans-serif';
    ctx.strokeText(hint, textX, y + 81, width - 82);
    ctx.fillText(hint, textX, y + 81, width - 82);
  }
}

/** Compact, passive labels beneath the view when the full XR menu is closed. */
export function createXRStickGuide(THREE, camera, { documentTarget = globalThis.document } = {}) {
  const canvas = documentTarget.createElement("canvas");
  [canvas.width, canvas.height] = canvasSize;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, toneMapped: false, depthTest: false, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
  mesh.name = "xr-stick-guide";
  mesh.position.fromArray(position);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.visible = false;
  mesh.raycast = () => {};
  camera.add(mesh);

  let input = { left: sample(null), right: sample(null) };
  let free = false, redraws = 0, previousKey = "", lastDraw = -Infinity;

  function update({ visible, free: enabled, left, right, groundMode, groundMessage = "", movementHint = "" } = {}, time = performance.now()) {
    if (!visible) {
      if (mesh.visible) {
        mesh.visible = false;
        input = { left: sample(null), right: sample(null) };
        free = false;
      }
      return;
    }

    const opening = !mesh.visible;
    mesh.visible = true;
    free = Boolean(enabled);
    input = { left: sample(left), right: sample(right) };
    const walking = groundMode === "walk";
    const rightHint = input.right.connected ?
      movementHint || (free ? groundMessage || (walking ? "地上を歩行中" : "") : "右スティックで移動") : "右コントローラーを確認";
    const key = [free, walking, rightHint, ...[input.left, input.right].flatMap(({ connected, axes }) =>
      [connected, ...axes.map(axis => Math.round(axis * 20))])].join(":");
    if (!opening && (key === previousKey || time - lastDraw < refreshInterval)) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawCard(ctx, cards.left, input.left, free && !walking ? "下で着地" : "", walking ? "上で飛行へ" : cards.left.vertical);
    drawCard(ctx, cards.right, input.right, rightHint);
    texture.needsUpdate = true;
    previousKey = key;
    lastDraw = time;
    redraws++;
  }

  return { update, getState: () => ({
    visible: mesh.visible, position: [...position], size: [...size], canvas: [...canvasSize],
    rects: { left: { ...cards.left.rect }, right: { ...cards.right.rect } },
    input: {
      left: { ...input.left, axes: [...input.left.axes] },
      right: { ...input.right, axes: [...input.right.axes] },
    },
    free, redraws,
  }) };
}
