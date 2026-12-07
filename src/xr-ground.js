import { validatePlacement } from "./placement.js";

export const xrWalkSpeed = 4.3;
const maxWalkStep = .45;

const standingFootprint = new Float32Array([
  -.5, 0, -.5, .5, 0, -.5, .5, 0, .5,
  -.5, 0, -.5, .5, 0, .5, -.5, 0, .5,
]);
const nearbyOffsets = [[0, 0], ...[2, 4, 6, 8].flatMap(radius =>
  Array.from({ length: 8 }, (_, i) => [radius * Math.cos(i * Math.PI / 4), radius * Math.sin(i * Math.PI / 4)]))];
const supportOffsets = [[0, 0], [-.28, -.28], [.28, -.28], [-.28, .28], [.28, .28]];

export function createXRGroundState() {
  return { mode: "flight", message: "", messageUntil: 0, floor: null, waitingForNeutral: false };
}

export function showXRGroundMessage(state, message, time) {
  state.message = message;
  state.messageUntil = time + 2500;
}

export function findXRLanding(x, z, getEnvironment, sample, occupied = []) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  for (const [dx, dz] of nearbyOffsets) {
    const cx = x + dx, cz = z + dz;
    if (occupied.some(({ min, max }) => cx + .5 >= min.x && cx - .5 <= max.x &&
        cz + .5 >= min.z && cz - .5 <= max.z)) continue;
    const footprint = { positions: standingFootprint, position: [cx, 0, cz], rotation: [0, 0, 0], scale: [1, 1, 1] };
    const result = validatePlacement(footprint, getEnvironment(footprint));
    if (!result.valid) continue;
    const heights = footSupportHeights(sample, cx, cz);
    if (!heights) continue;
    // At a seam, a loaded regional surface can rise above the covered core.
    // Use the same surface as the first walking frame, including that overlap.
    const floor = Math.max(result.position[1], ...heights);
    if (floor - Math.min(...heights) > maxWalkStep) continue;
    return { x: cx, z: cz, floor, nearby: dx !== 0 || dz !== 0 };
  }
  return null;
}

function footSupportHeights(sample, x, z) {
  const heights = supportOffsets.map(([dx, dz]) => sample(x + dx, z + dz));
  return heights.every(Number.isFinite) ? heights : null;
}

export function sampleXRFootHeight(sample, x, z) {
  const heights = footSupportHeights(sample, x, z);
  return heights ? Math.max(...heights) : null;
}

export function sampleXRWalkHeight(sample, from, to, currentFloor) {
  const dx = to.x - from.x, dz = to.z - from.z;
  // A slow frame may cover more than a single footprint. Verify along that
  // path so a gap cannot become walkable just because its far side is loaded.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .25));
  let floor = currentFloor;
  for (let i = 1; i <= steps; i++) {
    const heights = footSupportHeights(sample, from.x + dx * i / steps, from.z + dz * i / steps);
    if (!heights) return null;
    const next = Math.max(...heights);
    if (next - Math.min(...heights) > maxWalkStep || Math.abs(next - floor) > maxWalkStep) return null;
    floor = next;
  }
  return floor;
}
