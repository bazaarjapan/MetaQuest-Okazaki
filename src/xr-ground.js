import { validatePlacement } from "./placement.js";

export const xrWalkSpeed = 4.3;
const maxWalkStep = .45;

const standingFootprint = new Float32Array([
  -.5, 0, -.5, .5, 0, -.5, .5, 0, .5,
  -.5, 0, -.5, .5, 0, .5, -.5, 0, .5,
]);
const supportOffsets = [[0, 0], [-.28, -.28], [.28, -.28], [-.28, .28], [.28, .28]];

export function createXRGroundState() {
  return { mode: "flight", message: "", messageUntil: 0, floor: null, waitingForNeutral: false, nextLandingCheck: 0 };
}

export function showXRGroundMessage(state, message, time) {
  state.message = message;
  state.messageUntil = time + 2500;
}

export function findXRLanding(x, z, getEnvironment, sample, occupied = []) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (occupied.some(({ min, max }) => x + .5 >= min.x && x - .5 <= max.x &&
      z + .5 >= min.z && z - .5 <= max.z)) return null;
  const footprint = { positions: standingFootprint, position: [x, 0, z], rotation: [0, 0, 0], scale: [1, 1, 1] };
  const result = validatePlacement(footprint, getEnvironment(footprint));
  if (!result.valid) return null;
  const heights = footSupportHeights(sample, x, z);
  if (!heights) return null;
  // The footprint validation covers a wider area for obstacles. Use the same
  // support height as walking so switching modes cannot lift the viewer.
  const floor = Math.max(...heights);
  return Math.max(result.position[1], floor) - Math.min(...heights) <= maxWalkStep ? floor : null;
}

function footSupportHeights(sample, x, z) {
  const heights = supportOffsets.map(([dx, dz]) => sample(x + dx, z + dz));
  return heights.every(Number.isFinite) ? heights : null;
}

export function sampleXRFootHeight(sample, x, z) {
  const heights = footSupportHeights(sample, x, z);
  return heights ? Math.max(...heights) : null;
}

// Locate the actual ground intersection during level flight into an uphill
// surface. Keep contact at or below the previous altitude, even at a seam.
export function findXRLevelContact(sample, from, to, altitude, targetFloor) {
  if (targetFloor === altitude) return to;
  const startFloor = sampleXRFootHeight(sample, from.x, from.z);
  if (startFloor === null || startFloor > altitude) return null;
  let low = 0, high = 1, contact = from, contactFloor = startFloor;
  for (let i = 0; i < 8; i++) {
    const fraction = (low + high) / 2;
    const x = from.x + (to.x - from.x) * fraction;
    const z = from.z + (to.z - from.z) * fraction;
    const floor = sampleXRFootHeight(sample, x, z);
    if (floor === null) return null;
    if (floor > altitude) high = fraction;
    else { low = fraction; contact = { x, z }; contactFloor = floor; }
  }
  return altitude - contactFloor <= .005 ? contact : null;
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
