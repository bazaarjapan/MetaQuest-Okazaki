import { castlePosition } from "./castle-site.js";
import { castleGuideSite } from "./castle-guide.js";

export const viewpoints = {
  overview: {
    title: "駅と街を見渡す",
    description: "上空から、線路と道路のつながりを観察",
    position: [350, 340, 440],
    target: [20, 20, 0],
    question: "線路は街をどのように分けている？",
    detail: "線路を越えて東西を行き来できる場所を探してみよう。",
  },
  east: {
    title: "岡崎駅東口から見る",
    description: "線路をまたぐ駅舎と東口の広場を観察",
    position: [195, 76, 105],
    target: [95.92456, 20, 49.00273],
    question: "駅の近くには、どんな建物が集まっている？",
    detail:
      "建物の高さや大きさ、道路との位置関係に注目してみよう。用途は形だけで決めつけず、地図と比べよう。",
  },
  west: {
    title: "駅の西側から見る",
    description: "東側と見比べて、街の違いを探す",
    position: [-70, 76, 10],
    target: [95.92456, 20, 49.00273],
    question: "東側と西側で、街のつくりはどう違う？",
    detail:
      "道路の向きや建物の密度を比べよう。違いが生まれた理由も考えてみよう。",
  },
  castle: {
    title: "岡崎城",
    description: "岡崎城公園で復興天守と石垣を見学",
    position: [castlePosition[0] + 38, castlePosition[1] + 23, castlePosition[2] - 58],
    target: [castlePosition[0], castlePosition[1] + 16.6, castlePosition[2]],
    ground: castlePosition[1],
    region: true,
    question: "天守はどんな場所に建っている？",
    detail: "天守の白壁、瓦屋根、石垣と、周りの地形を見比べよう。",
  },
  "castle-guide": {
    title: "岡崎ガイド",
    description: "岡崎城のそばで案内役に会う",
    position: [castleGuideSite.x + .20, castleGuideSite.ground + 1.68, castleGuideSite.z - 3.85],
    target: [castleGuideSite.x, castleGuideSite.ground + 1.16, castleGuideSite.z],
    ground: castleGuideSite.ground,
    region: true,
    question: "岡崎城の見どころ",
    detail: "近づくと「話す」ボタンが出ます。",
  },
  higashi: {
    title: "名鉄 東岡崎駅",
    description: "南口のSWING MALLと線路をまたぐ東改札",
    position: [1007, 30, -2798],
    target: [994, 25.5, -2858],
    vrPosition: [1053, 29, -2915],
    vrTarget: [1047, 31, -2891.3],
    ground: 19.6,
    region: true,
    question: "名鉄の東岡崎駅と南口",
    detail: "東改札からオト リバーサイド テラスへ、デッキが続いています。",
  },
  "higashi-river": {
    title: "乙川とリバーサイド テラス",
    description: "川沿いの遊歩道と、東岡崎駅に続く曲線デッキ",
    position: [1353, 118, -3062],
    target: [1097, 22, -2900],
    vrPosition: [1139, 22, -2967],
    vrTarget: [1200, 23, -2932],
    ground: 17.3,
    region: true,
    question: "乙川と駅をつなぐデッキ",
    detail: "広場に騎馬像があり、川沿いの遊歩道へつながっています。",
  },
  "higashi-street": {
    title: "東岡崎駅前通り",
    description: "明大寺本町の商店やホテルが並ぶ通り",
    position: [1003, 23, -2934],
    target: [955, 20.5, -2952],
    vrPosition: [1003, 20.2, -2934],
    ground: 18,
    region: true,
    question: "明大寺本町の駅前通り",
    detail: "駅前通りから、乙川を渡る桜城橋へつながっています。",
  },
  okasho: {
    title: "岡崎商業高校",
    description: "栄町の校舎と運動場",
    position: [2100, 25.3, -2510],
    target: [2099, 22.7, -2456],
    vrPosition: [2100, 22.2, -2504],
    ground: 20.5,
    region: true,
    question: "岡崎商業高校の校舎",
    detail: "正門から見える校舎の窓や、運動場との位置関係を見てみましょう。",
  },
  "okazaki-park": {
    title: "岡崎城公園",
    description: "大手門・龍城堀の神橋・五万石ふじ",
    position: [367, 26.2, -3521],
    target: [339.89, 24.4, -3526.77],
    vrPosition: [361, 22.82, -3526],
    ground: 21.15,
    region: true,
    question: "岡崎城公園の大手門",
    detail: "御影石の大手門を見学し、天守の南側にある赤い神橋や藤棚へ向かってみましょう。",
  },
};
export function deadzone(value, threshold = 0.18) {
  const axis = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
  return Math.abs(axis) < threshold
    ? 0
    : (Math.sign(axis) * (Math.abs(axis) - threshold)) / (1 - threshold);
}
export function clampPosition(p) {
  p.x = Math.max(-265, Math.min(265, p.x));
  p.z = Math.max(-325, Math.min(325, p.z));
  p.y = Math.max(20, Math.min(300, p.y));
  return p;
}
export function stickAxes(gamepad) {
  const a = gamepad?.axes ?? [];
  return [
    deadzone(a.length >= 4 ? a[2] : (a[0] ?? 0)),
    deadzone(a.length >= 4 ? a[3] : (a[1] ?? 0)),
  ];
}

export const flightConfig = Object.freeze({
  horizontalMaxSpeed: 12,
  verticalMaxSpeed: 6,
  yawSpeed: Math.PI / 6,
});

// Cover classroom devices rendering at 4 fps, while bounding travel after a
// hitch. A suspended animation loop must never replay its missing seconds.
export const maxMovementFrameSeconds = 0.25;
export function movementFrameSeconds(previousTime, time) {
  if (!Number.isFinite(previousTime) || !Number.isFinite(time)) return 0;
  const elapsed = (time - previousTime) / 1000;
  if (elapsed <= 0 || elapsed >= 1) return 0;
  return Math.min(elapsed, maxMovementFrameSeconds);
}

export function createFlightState() {
  return resetFlight({});
}

export function resetFlight(state) {
  state.horizontalSpeed = 0;
  state.verticalSpeed = 0;
  return state;
}

function safeAxis(value) {
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

// Inputs are the already-deadzoned values returned by stickAxes(). Outputs are
// local linear velocities (m/s) and yaw angular velocity (rad/s), not distances.
// Speed depends only on current deflection, never on the duration of a hold.
export function updateFlight(state, input = {}, _dt = 0) {
  const leftX = safeAxis(input?.left?.[0]);
  const leftY = safeAxis(input?.left?.[1]);
  const rightX = safeAxis(input?.right?.[0]);
  const rightY = safeAxis(input?.right?.[1]);
  const horizontalLength = Math.hypot(rightX, rightY);
  const horizontalMagnitude = Math.min(1, horizontalLength);
  const horizontalDirection = horizontalLength
    ? [rightX / horizontalLength, rightY / horizontalLength]
    : null;

  state.horizontalSpeed = horizontalMagnitude * flightConfig.horizontalMaxSpeed;
  state.verticalSpeed = Math.abs(leftY) * flightConfig.verticalMaxSpeed;

  return {
    strafe: horizontalDirection
      ? horizontalDirection[0] * state.horizontalSpeed
      : 0,
    forward: rightY
      ? -horizontalDirection[1] * state.horizontalSpeed
      : 0,
    rise: leftY ? -leftY * flightConfig.verticalMaxSpeed : 0,
    yaw: leftX ? -leftX * flightConfig.yawSpeed : 0,
    horizontalSpeed: state.horizontalSpeed,
    verticalSpeed: state.verticalSpeed,
  };
}
