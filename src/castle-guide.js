import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const castleGuideSite = Object.freeze({ x: 229, z: -3391, ground: 19.833 });
export const castleGuideTalkDistance = 5.5;
const visibleDistance = 110;

function chestLettering(THREE, documentTarget) {
  const canvas = documentTarget?.createElement("canvas");
  if (!canvas) return null;
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.beginPath();
  ctx.roundRect(5, 5, 246, 118, 20);
  ctx.fillStyle = "#f6fdfb";
  ctx.fill();
  ctx.strokeStyle = "#67b7aa";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = "#113b41";
  ctx.font = 'bold 84px "Yu Gothic", Meiryo, "Noto Sans CJK JP", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("岡崎", 128, 68, 209);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(.57, .285), material);
  panel.position.set(0, .98, .329);
  return panel;
}

function createFigure(THREE, documentTarget) {
  const guide = new THREE.Group();
  guide.name = "okazaki-castle-guide";
  guide.rotation.y = Math.PI;
  const material = (color, properties = {}) => new THREE.MeshStandardMaterial({ color, roughness: .5, ...properties });
  const ceramic = material(0xfffaf0, { roughness: .38 });
  const trim = material(0xcadfdf);
  const teal = material(0x237f79);
  const glass = material(0x123a43, { roughness: .22, metalness: .16, emissive: 0x051116 });
  const light = material(0xc5fff4, { emissive: 0x70e5cf, emissiveIntensity: .6 });
  const round = new THREE.SphereGeometry(1, 16, 10);
  const smallRound = new THREE.SphereGeometry(1, 12, 8);

  // Bake rigid parts by material so only the waving arm needs its own transform.
  const batch = new Map();
  function add(geometry, finish) {
    if (!batch.has(finish)) batch.set(finish, []);
    batch.get(finish).push(geometry);
  }
  function ellipsoid(finish, x, y, z, width, height, depth, base = round) {
    add(base.clone().scale(width, height, depth).translate(x, y, z), finish);
  }
  function bake(parent) {
    for (const [finish, pieces] of batch) {
      const combined = mergeGeometries(pieces);
      combined.computeBoundingSphere();
      parent.add(new THREE.Mesh(combined, finish));
      for (const geometry of pieces) geometry.dispose();
    }
    batch.clear();
  }

  // Porcelain-like shell, short boots, and an inset navy-green display.
  ellipsoid(ceramic, 0, .875, 0, .422, .483, .307);
  ellipsoid(teal, 0, 1.312, 0, .261, .079, .248);
  ellipsoid(ceramic, 0, 1.615, .003, .464, .399, .364);
  ellipsoid(trim, 0, 1.642, .276, .372, .231, .1);
  ellipsoid(glass, 0, 1.644, .305, .346, .205, .098);

  for (const side of [-1, 1]) {
    ellipsoid(trim, side * .165, .32, -.016, .09, .18, .114, smallRound);
    ellipsoid(ceramic, side * .175, .147, .067, .168, .133, .223);
    ellipsoid(teal, side * .175, .053, .067, .167, .051, .223, smallRound);
    ellipsoid(ceramic, side * .411, 1.587, .008, .103, .146, .136);
    ellipsoid(teal, side * .494, 1.59, .008, .038, .077, .078, smallRound);
    ellipsoid(light, side * .522, 1.59, .008, .013, .039, .039, smallRound);
    ellipsoid(light, side * .11, 1.677, .397, .037, .055, .014, smallRound);
  }
  const smile = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-.059, 1.579, .402), new THREE.Vector3(0, 1.534, .411),
    new THREE.Vector3(.059, 1.579, .402),
  );
  add(new THREE.TubeGeometry(smile, 10, .012, 5, false), light);

  // A little single status light gives this guide its own silhouette.
  const mast = new THREE.CylinderGeometry(.023, .032, .112, 10);
  mast.rotateZ(.18).translate(-.157, 2.005, -.006);
  add(mast, teal);
  ellipsoid(light, -.169, 2.07, -.006, .043, .04, .043, smallRound);
  bake(guide);

  function arm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * .405, 1.131, -.012);
    pivot.rotation.z = side * .21;
    guide.add(pivot);
    ellipsoid(teal, 0, -.034, 0, .105, .084, .105, smallRound);
    ellipsoid(ceramic, 0, -.166, .005, .118, .147, .112);
    ellipsoid(trim, 0, -.284, .017, .095, .055, .096, smallRound);
    ellipsoid(ceramic, 0, -.35, .019, .103, .085, .093, smallRound);
    bake(pivot);
    return pivot;
  }
  arm(-1);
  const wavingArm = arm(1);
  const lettering = chestLettering(THREE, documentTarget);
  if (lettering) guide.add(lettering);
  round.dispose();
  smallRound.dispose();
  return { guide, wavingArm };
}

export function createCastleGuide(THREE, { scene, heightAt, documentTarget = globalThis.document }) {
  let figure = null;
  let ground = null, lastHeightCheck = -Infinity;
  let nearby = false, waveAt = -Infinity, waveReady = true, lastFrame = null;

  function update(observer, time, enabled, referenceHeight = observer.y) {
    const dx = observer.x - castleGuideSite.x;
    const dz = observer.z - castleGuideSite.z;
    const distance = Math.hypot(dx, dz);
    if (!enabled || !(distance <= visibleDistance)) {
      if (figure) figure.guide.visible = false;
      ground = null;
      lastHeightCheck = -Infinity;
      nearby = false;
      waveReady = true;
      lastFrame = null;
      return;
    }
    if (time < lastHeightCheck || time - lastHeightCheck >= 400) {
      const height = heightAt(castleGuideSite.x, castleGuideSite.z);
      ground = Number.isFinite(height) ? height : null;
      lastHeightCheck = time;
    }
    if (ground === null) {
      if (figure) figure.guide.visible = false;
      nearby = false;
      waveReady = true;
      lastFrame = null;
      return;
    }
    if (!figure) {
      figure = createFigure(THREE, documentTarget);
      figure.guide.visible = false;
      scene.add(figure.guide);
    }
    const elevationDelta = Math.abs(referenceHeight - ground);
    nearby = distance <= castleGuideTalkDistance && elevationDelta <= 3.6;
    if (nearby && waveReady) {
      waveAt = time;
      waveReady = false;
    } else if (distance > castleGuideTalkDistance + 1 || elevationDelta > 4.6) {
      waveReady = true;
    }
    const guide = figure.guide;
    guide.position.set(castleGuideSite.x, ground, castleGuideSite.z);
    if (distance > .15 && (!guide.visible || distance < 24)) {
      const target = Math.atan2(dx, dz);
      const turn = target - guide.rotation.y;
      const frameGap = Math.min(Math.max(0, time - lastFrame), 100);
      const blend = !guide.visible || lastFrame === null ? 1 : 1 - Math.exp(-frameGap / 130);
      guide.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
    }
    guide.visible = true;
    lastFrame = time;
    const elapsed = (time - waveAt) / 1000;
    const raise = nearby && elapsed >= 0 && elapsed < 1.8 ? Math.min(1, elapsed / .32, (1.8 - elapsed) / .38) : 0;
    figure.wavingArm.rotation.z = raise > 0 ? .21 + raise * (1.88 + .25 * Math.sin(elapsed * 13)) : .21;
  }

  return {
    update,
    getState: () => ({
      visible: figure?.guide.visible ?? false,
      nearby,
      position: ground === null ? null : [castleGuideSite.x, ground, castleGuideSite.z],
    }),
  };
}
