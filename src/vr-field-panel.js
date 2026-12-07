import { castleGuideCopy } from "./castle-guide-copy.js";

export const vrFieldPanelLayout = Object.freeze({
  position: Object.freeze([0, 0, -1.8]),
  size: Object.freeze([1.4, 1.12]),
  canvas: Object.freeze([1280, 1024]),
  maxRefreshHz: 15,
});

const tabs = [
  { action: "tab-observe", tab: "observe", label: "見学", x: 40, y: 94, w: 384, h: 76 },
  { action: "tab-region", tab: "region", label: "広域", x: 448, y: 94, w: 384, h: 76 },
  { action: "tab-workshop", tab: "workshop", label: "作品", x: 856, y: 94, w: 384, h: 76 },
];
const closeButton = Object.freeze({ action: "close", label: "閉じる ×", x: 1040, y: 10, w: 200, h: 76 });
export const fieldRegionMapRect = Object.freeze({ x: 40, y: 196, w: 922, h: 584 });
const workshopRect = Object.freeze({ x: 40, y: 186, w: 1184, h: 638.25 });
const within = (rect, x, y) => x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
const pointerHands = Object.freeze(["left", "right"]);
const pointerColors = Object.freeze({ left: "#6fe7ff", right: "#ffce75" });
const clickFlashMs = 180;
const isKnownHand = (hand) => hand === "left" || hand === "right";

function drawWrappedText(context, text, x, y, width, lineHeight) {
  let line = "";
  for (const character of text) {
    if (line && context.measureText(line + character).width > width) {
      context.fillText(line, x, y);
      y += lineHeight;
      line = "";
    }
    line += character;
  }
  if (line) context.fillText(line, x, y);
}

function drawCastleGuide(context) {
  context.textAlign = "left";
  context.fillStyle = "#b9f1dc";
  context.font = "bold 40px sans-serif";
  context.fillText(castleGuideCopy.title, 64, 486, 1136);
  context.fillStyle = "#f0f7f8";
  context.font = "32px sans-serif";
  drawWrappedText(context, castleGuideCopy.greeting, 64, 534, 1136, 38);

  for (const [index, fact] of castleGuideCopy.facts.entries()) {
    const x = 64 + index * 580;
    context.fillStyle = "#1b3546";
    context.beginPath();
    context.roundRect(x, 600, 556, 211, 16);
    context.fill();
    context.fillStyle = "#b9f1dc";
    context.font = "bold 32px sans-serif";
    context.fillText(fact.title, x + 24, 642, 508);
    context.fillStyle = "#f0f7f8";
    context.font = "30px sans-serif";
    drawWrappedText(context, fact.text, x + 24, 684, 508, 36);
  }
}

/** The interactive VR menu uses a shared texture and mesh. */
export function createVRFieldPanel(THREE, { camera, controllerHud, vrWorkshop,
  getViewState = () => ({}), onAction = () => {}, drawMap = () => {},
  onClose = () => {}, documentTarget = globalThis.document } = {}) {
  const canvas = documentTarget.createElement("canvas");
  [canvas.width, canvas.height] = vrFieldPanelLayout.canvas;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter;
  const geometry = new THREE.PlaneGeometry(...vrFieldPanelLayout.size);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true,
    depthTest: false, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "vr-field-note-panel"; mesh.position.fromArray(vrFieldPanelLayout.position);
  mesh.renderOrder = 1001; mesh.frustumCulled = false; mesh.visible = false;
  camera.add(mesh);
  let tab = "observe", expanded = true, xrActive = false, interactive = false, hovered = null;
  let progress = 0, exiting = false, lastKey = "", lastDraw = -Infinity, redraws = 0, disposed = false;
  let lastTime = 0, feedbackGeneration = 0;
  // Reuse these slots for both rays; no spatial resources are allocated per frame.
  const hoveredHands = { left: null, right: null };
  const flashes = { left: { action: null, until: 0 }, right: { action: null, until: 0 } };

  function clearFeedback() {
    hovered = null; feedbackGeneration++;
    for (const hand of pointerHands) {
      hoveredHands[hand] = null; flashes[hand].action = null; flashes[hand].until = 0;
    }
  }
  function isHovered(action) {
    return hovered === action || hoveredHands.left === action || hoveredHands.right === action;
  }
  function enabledHover(action, list) {
    return typeof action === "string" && list.some((entry) => entry.action === action && entry.enabled) ? action : null;
  }
  function pruneFeedback(time, list = actions()) {
    if (!mesh.visible || !interactive || exiting) { clearFeedback(); return; }
    hovered = enabledHover(hovered, list);
    for (const hand of pointerHands) {
      hoveredHands[hand] = enabledHover(hoveredHands[hand], list);
      if (time >= flashes[hand].until || !enabledHover(flashes[hand].action, list)) {
        flashes[hand].action = null; flashes[hand].until = 0;
      }
    }
  }
  function flash(action, hand, generation = feedbackGeneration) {
    if (generation !== feedbackGeneration || !isKnownHand(hand) || !mesh.visible || !interactive || exiting ||
      !enabledHover(action, actions())) return;
    flashes[hand].action = action; flashes[hand].until = lastTime + clickFlashMs;
  }

  function returnRect() {
    return { action: "return", label: "2Dに戻る", x: 40, y: 838,
      w: 1184, h: 148, enabled: expanded && !exiting };
  }
  function actions() {
    if (!expanded) return [];
    const view = getViewState(), result = [returnRect(), { ...closeButton, enabled: !exiting }];
    result.push(...tabs.map((entry) => ({ ...entry, enabled: !exiting })));
    if (tab === "observe") {
      const showGuideButton = view.guideOpen || view.guideNear;
      const showPunchButton = view.punchEnabled && !view.guideOpen;
      const sideActions = Number(Boolean(showGuideButton)) + Number(Boolean(showPunchButton));
      const width = sideActions === 2 ? 384 : sideActions === 1 ? 580 : 1184;
      result.push(
        ...[["overview", "上空", 40], ["east", "東側", 448], ["west", "西側", 856]]
          .map(([action, label, x]) => ({ action, label, x, y: 198, w: 384, h: 110, enabled: !exiting })),
        { action: "free", label: view.guideOpen ? "移動を再開" : `自由移動 ${view.free ? "ON" : "OFF"}`, x: 40, y: 330,
          w: width, h: 96, enabled: !exiting });
      if (showGuideButton) result.push({
        action: view.guideOpen ? "castle-guide-close" : "castle-guide-talk",
        label: view.guideOpen ? "案内を閉じる" : "案内役と話す",
        x: 40 + width + 24, y: 330, w: width, h: 96, enabled: !exiting,
      });
      if (showPunchButton) result.push({ action: "punch", label: "パンチ",
        x: 40 + (showGuideButton ? 2 : 1) * (width + 24), y: 330, w: width, h: 96, enabled: !exiting });
    }
    if (tab === "region") result.push(
      { action: "map", ...fieldRegionMapRect, enabled: Boolean(view.regionReady && !exiting) },
      ...[["region-east", "駅へ戻る"], ["castle", "岡崎城"], ["castle-guide", "岡崎ガイド"],
        ["higashi", "東岡崎駅"], ["higashi-river", "乙川テラス"], ["higashi-street", "駅前通り"],
        ["okasho", "岡崎商業高校"], ["okazaki-park", "岡崎城公園"]]
        .map(([action, label], i) => ({
          action, label, x: 984, y: 196 + i * 79, w: 232, h: 70,
          enabled: !exiting && (action === "region-east" || Boolean(view.regionReady)),
        })));
    if (tab === "workshop") {
      const state = vrWorkshop.getState(), sx = workshopRect.w / state.canvas[0], sy = workshopRect.h / state.canvas[1];
      result.push(...state.actions.map((entry) => ({ ...entry,
        x: workshopRect.x + entry.x * sx, y: workshopRect.y + entry.y * sy,
        w: entry.w * sx, h: entry.h * sy, enabled: Boolean(entry.enabled && interactive && !exiting) })));
    }
    return result;
  }
  function isWorkshopAction(action) {
    return tab === "workshop" && action !== "close" && action !== "return" && !action.startsWith("tab-");
  }
  function synchronizeContent(time) {
    controllerHud.setEmbeddedVisible(mesh.visible && expanded && tab === "observe" && !getViewState().guideOpen);
    vrWorkshop.update({ xr: mesh.visible, visible: interactive && expanded && tab === "workshop",
      hover: hovered, time: time / 1000 });
  }
  function draw(time, force = false) {
    const view = getViewState(), hud = controllerHud.getState(), workshop = vrWorkshop.getState();
    const showingGuide = tab === "observe" && Boolean(view.guideOpen);
    const key = JSON.stringify({ visible: mesh.visible, expanded, tab, hovered, hoveredHands,
      flashLeft: flashes.left.action, flashRight: flashes.right.action, exiting,
      progress: Math.round(progress * 100), free: view.free,
      location: view.location,
      groundMode: view.groundMode, groundMessage: view.groundMessage,
      horizontal: Number(view.horizontalSpeed ?? 0).toFixed(1), vertical: Number(view.verticalSpeed ?? 0).toFixed(1),
      regionReady: view.regionReady, mapSecond: tab === "region" ? Math.floor(time / 1000) : 0,
      guideNear: tab === "observe" && Boolean(view.guideNear), showingGuide,
      punchEnabled: tab === "observe" && Boolean(view.punchEnabled),
      hud: tab === "observe" && !showingGuide ? hud.renderCount : 0,
      workshop: tab === "workshop" ? workshop.redraws : 0 });
    if (!force && (key === lastKey || time - lastDraw < 1000 / vrFieldPanelLayout.maxRefreshHz)) return;
    lastKey = key; lastDraw = time; redraws++;
    const c = canvas.getContext("2d");
    if (!c) return;
    c.clearRect(0, 0, canvas.width, canvas.height);
    if (!expanded) { texture.needsUpdate = true; return; }
    c.fillStyle = "rgba(8,20,35,.96)"; c.beginPath();
    c.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 28); c.fill();
    c.strokeStyle = "#83cfbf"; c.lineWidth = 3; c.stroke();
    c.textAlign = "left"; c.fillStyle = "white"; c.font = "bold 30px sans-serif";
    c.fillText("岡崎まち フィールドノート", 40, 36, 650);
    c.font = "bold 23px sans-serif"; c.fillStyle = "#ffe1a9";
    c.fillText(view.groundMessage || (view.groundMode === "walk" ? "歩行中 · 左スティック上で飛行" : "右手の A で地上へ"), 465, 36, 230);
    c.font = "bold 28px sans-serif"; c.fillStyle = "#b9f1dc";
    if (view.location) c.fillText(`現在地 · JR岡崎駅から ${view.location}`, 40, 76, 568);
    c.font='18px sans-serif';c.textAlign='right';c.fillStyle='#b4cdd3';
    c.fillText('出典：PLATEAU・国土地理院（加工）',1016,34,380);
    c.font = "24px sans-serif"; c.fillStyle = "#b9f1dc";
    c.fillText("左手の X 短押しで開閉", 1016, 76, 384);

    const drawButton = (entry, selected = false) => {
      const active = entry.enabled !== false;
      c.fillStyle = active ? isHovered(entry.action) ? "#386f85" :
        entry.action === "return" ? "#1b665b" : selected ? "#33675e" : "#244253" : "#172a38";
      c.beginPath(); c.roundRect(entry.x, entry.y, entry.w, entry.h, 16); c.fill();
      c.strokeStyle = active && isHovered(entry.action) ? "white" : selected ? "#9bf3d5" : "#547789";
      c.lineWidth = active && isHovered(entry.action) ? 4 : 2; c.stroke();
      c.fillStyle = active ? "white" : "#7d929d"; c.font = "bold 34px sans-serif"; c.textAlign = "center";
      c.fillText(entry.label, entry.x + entry.w / 2, entry.y + entry.h / 2 + 12, entry.w - 32);
    };
    const list = actions();
    if (expanded) {
      for (const entry of list) {
        if (entry.tab) drawButton(entry, tab === entry.tab);
        else if (entry.action !== "return" && !isWorkshopAction(entry.action) && entry.label) drawButton(entry);
      }
      if (tab === "observe") {
        if (showingGuide) drawCastleGuide(c);
        else {
          const canvases = controllerHud.getCanvases();
          c.drawImage(canvases.left, 40, 442, 540, 380);
          c.drawImage(canvases.right, 684, 442, 540, 380);
        }
      } else if (tab === "region") {
        if (view.regionReady) drawMap(c, fieldRegionMapRect);
        else {
          c.fillStyle = "#c5dce5"; c.font = "28px sans-serif"; c.textAlign = "left";
          c.fillText("広域マップを読み込んでいます。", 40, 260, 920);
        }
        c.fillStyle = "#c5dce5"; c.font = "24px sans-serif"; c.textAlign = "left";
        c.fillText("地図を指してトリガーで移動　　灰：建物区画　緑：駅　橙：現在地", 40, 817, 922);
      } else c.drawImage(vrWorkshop.getCanvas(), workshopRect.x, workshopRect.y, workshopRect.w, workshopRect.h);
    }
    const exit = returnRect();
    drawButton({ ...exit, label: exiting ? "2Dに戻っています…" : isHovered("return") ?
      "2Dに戻る · トリガーで選択" : "2Dに戻る · Xを1.5秒長押し" });
    if (progress > 0) {
      c.fillStyle = "#94f5ce"; c.fillRect(exit.x + 8, exit.y + exit.h - 10, (exit.w - 16) * progress, 5);
    }
    // Highlight the exact shared-canvas rectangles, including embedded workshop
    // buttons. Two inset outlines remain visible when both hands aim at one target.
    for (const entry of list) {
      if (!entry.enabled) continue;
      for (const hand of pointerHands) {
        const pressed = flashes[hand].action === entry.action;
        if (hoveredHands[hand] !== entry.action && !pressed) continue;
        const inset = hand === "left" ? 3 : 8;
        c.beginPath(); c.roundRect(entry.x + inset, entry.y + inset,
          entry.w - inset * 2, entry.h - inset * 2, Math.max(4, 16 - inset));
        if (pressed) { c.fillStyle = "rgba(168,255,215,.22)"; c.fill(); }
        c.strokeStyle = pressed ? "#a8ffd7" : pointerColors[hand]; c.lineWidth = 4; c.stroke();
      }
    }
    texture.needsUpdate = true;
  }
  function changeExpanded(value) {
    if (disposed) return;
    expanded = Boolean(value);
    // Keep menu visibility separate from the session and controller state.
    if (!expanded) onClose();
    mesh.visible = xrActive && expanded;
    if (!mesh.visible) interactive = false;
    clearFeedback(); synchronizeContent(lastTime); draw(lastTime, true);
  }
  function selectTab(value) {
    if (!tabs.some((entry) => entry.tab === value)) return false;
    tab = value; clearFeedback();
    synchronizeContent(lastTime); draw(lastTime, true); return true;
  }
  function actionAt(x, y, { handedness = "right" } = {}) {
    if (disposed || !mesh.visible || !interactive || exiting) return null;
    const entry = actions().find((entry) => within(entry, x, y) && entry.enabled);
    if (!entry) return null;
    // Embedded workshop coordinates are validated by its live permission gate.
    if (isWorkshopAction(entry.action)) {
      if (!isKnownHand(handedness)) return null;
      return vrWorkshop.actionAt((x - workshopRect.x) * vrWorkshop.getCanvas().width / workshopRect.w,
        (y - workshopRect.y) * vrWorkshop.getCanvas().height / workshopRect.h);
    }
    return entry.action;
  }
  function hit(raycaster, options) {
    if (disposed || !mesh.visible) return null;
    mesh.updateWorldMatrix(true, false);
    const intersection = raycaster.intersectObject(mesh, false)[0];
    if (!intersection?.uv) return null;
    const x = intersection.uv.x * canvas.width, y = (1 - intersection.uv.y) * canvas.height;
    return { ...intersection, x, y, action: actionAt(x, y, options) };
  }
  async function activate(action, { x, y, handedness = "right" } = {}) {
    if (disposed || !mesh.visible || !interactive || exiting) return false;
    const entry = actions().find((entry) => entry.action === action && entry.enabled);
    if (!entry) return false;
    if (action === "close") { changeExpanded(false); return true; }
    if (action.startsWith("tab-")) {
      const selected = selectTab(entry.tab); if (selected) flash(action, handedness); return selected;
    }
    const generation = feedbackGeneration;
    if (isWorkshopAction(action)) {
      if (!isKnownHand(handedness)) return false;
      const accepted = await vrWorkshop.activate(action);
      if (accepted) flash(action, handedness, generation);
      return accepted;
    }
    const result = await onAction(action, { x, y, rect: { ...entry } });
    if (result === false) return false;
    flash(action, handedness, generation); return true;
  }
  function getState() {
    const list = actions().map(({ action, x, y, w, h, enabled }) => ({ action, x, y, w, h, enabled }));
    return { name: mesh.name, visible: mesh.visible, position: mesh.position.toArray(),
      size: [vrFieldPanelLayout.size[0], vrFieldPanelLayout.size[1] * mesh.scale.y],
      canvas: [canvas.width, canvas.height], tab, expanded, guideExpanded: expanded,
      hovered, hoveredActions: [...new Set([hoveredHands.left, hoveredHands.right, hovered].filter(Boolean))],
      hoveredHands: { ...hoveredHands },
      perHand: Object.fromEntries(pointerHands.map((hand) => [hand, {
        hovered: hoveredHands[hand], flashAction: flashes[hand].action, flashUntil: flashes[hand].until }])),
      redraws, meshCount: disposed ? 0 : 1, panelCount: Number(mesh.visible && !disposed),
      rendered: { panelCount: Number(mesh.visible && !disposed) },
      hudRects: { left: { x: 40, y: 442, w: 540, h: 380 }, right: { x: 684, y: 442, w: 540, h: 380 } },
      actions: list, actionRects: Object.fromEntries(list.map((entry) => [entry.action, { ...entry }])),
      progress, exiting, interactive };
  }
  function getReturnState() {
    const rect = returnRect(), size = getState().size;
    return { position: [mesh.position.x + ((rect.x + rect.w / 2) / canvas.width - .5) * size[0],
      mesh.position.y + (.5 - (rect.y + rect.h / 2) / canvas.height) * size[1], mesh.position.z],
      size: [rect.w / canvas.width * size[0], rect.h / canvas.height * size[1]],
      rect: { ...rect }, visible: mesh.visible, progress, exiting, hovered: isHovered("return") };
  }
  draw(0, true);
  return { mesh, hit, actionAt, activate, selectTab, setExpanded: changeExpanded,
    toggleExpanded: () => changeExpanded(!expanded), getState, getReturnState,
    update({ xr = xrActive, interactive: nextInteractive = interactive, hovered: nextHover,
      hoveredHands: nextHoveredHands,
      progress: nextProgress = progress, exiting: nextExiting = exiting, time = performance.now() } = {}) {
      if (disposed) return;
      xrActive = Boolean(xr);
      const visible = xrActive && expanded, changed = mesh.visible !== visible;
      mesh.visible = visible; interactive = Boolean(mesh.visible && nextInteractive);
      progress = Number.isFinite(nextProgress) ? Math.max(0, Math.min(1, nextProgress)) : 0;
      exiting = Boolean(nextExiting); lastTime = Number.isFinite(time) ? time : performance.now();
      if (!visible) {
        if (changed) { clearFeedback(); synchronizeContent(lastTime); }
        return;
      }
      if (nextHoveredHands !== undefined) {
        for (const hand of pointerHands) hoveredHands[hand] = nextHoveredHands?.[hand] ?? null;
        hovered = nextHover !== undefined ? nextHover : hoveredHands.right ?? hoveredHands.left;
      } else if (nextHover !== undefined) {
        hovered = nextHover; hoveredHands.left = null; hoveredHands.right = nextHover;
      }
      pruneFeedback(lastTime); synchronizeContent(lastTime); draw(lastTime, changed);
    },
    dispose() {
      if (disposed) return;
      disposed = true; mesh.visible = false; clearFeedback(); mesh.removeFromParent();
      controllerHud.setEmbeddedVisible(false); vrWorkshop.update({ xr: false });
      texture.dispose(); material.dispose(); geometry.dispose();
    } };
}
