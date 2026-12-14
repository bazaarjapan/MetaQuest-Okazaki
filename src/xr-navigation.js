import { stickAxes } from "./motion.js";

// Horizontal movement follows the centre-eye orientation, never its pitch.
// At a vertical gaze there is no horizontal forward; retain the last heading.
export function horizontalViewAxes(orientation, fallbackYaw = 0) {
  let yaw = Number.isFinite(fallbackYaw) ? fallbackYaw : 0;
  const { x, y, z, w } = orientation ?? {};
  const length = Math.hypot(x, y, z, w);
  if ([x, y, z, w].every(Number.isFinite) && length > 1e-8) {
    const qx = x / length, qy = y / length, qz = z / length, qw = w / length;
    const fx = -2 * (qx * qz + qw * qy), fz = -(1 - 2 * (qx * qx + qy * qy));
    if (Math.hypot(fx, fz) > 0.01) yaw = Math.atan2(-fx, -fz);
  }
  return { yaw, forward: [-Math.sin(yaw), 0, -Math.cos(yaw)], right: [Math.cos(yaw), 0, -Math.sin(yaw)] };
}

export function createXRFlightStart() { return { pending: false, seenPose: false, seenRight: false, recovery: null, rightReady: false }; }
export function armXRFlightStart(start) { cancelXRFlightStart(start); start.pending = true; }
export function cancelXRFlightStart(start) {
  start.pending = start.seenPose = start.seenRight = start.rightReady = false;
  start.recovery = null;
}

// Only the trigger and the Quest face buttons operate the scene. Squeezing
// the grip or clicking a thumbstick must not block a centered stick.
export function xrActionPressed(gamepad) {
  const buttons = gamepad?.buttons;
  return Boolean(buttons?.[0]?.pressed || buttons?.[4]?.pressed || buttons?.[5]?.pressed);
}

function centered(gamepad) {
  return stickAxes(gamepad).every(axis => axis === 0);
}

export function neutralXRGamepad(gamepad) {
  return !xrActionPressed(gamepad) && centered(gamepad);
}

// A deliberate Mode 2 translation is also a resume command. Only the right
// stick has to return to centre. Never replay a deflection held across a stop.
export function pollXRPlaneStart(start, right, allowed) {
  if (!allowed || !right || xrActionPressed(right.gamepad)) {
    start.rightReady = false;
    return false;
  }
  if (centered(right.gamepad)) {
    start.rightReady = true;
    return false;
  }
  const resume = start.rightReady;
  start.rightReady = false;
  return resume;
}

export function xrSticksCentered(left, right) {
  return centered(right.gamepad) && (!left || centered(left.gamepad));
}

// A controller interruption allows one new gesture. Require a neutral sample
// from the current sources, even when a held left stick is still masked.
export function pollXRStickRecovery(start, left, right, acquired) {
  if (!start.recovery) return false;
  if (!right || xrActionPressed(left?.gamepad) || xrActionPressed(right.gamepad)) {
    start.recovery = "center";
    return false;
  }
  if (acquired) start.recovery = "center";
  if (xrSticksCentered(left, right)) {
    start.recovery = "ready";
    return false;
  }
  if (start.recovery !== "ready") return false;
  start.recovery = null;
  return true;
}

// One default per deliberate session entry. Never re-arm after a safety stop.
// A stick held while entering VR must first return to its deadzone.
export function pollXRFlightStart(start, { allowed, ready, visible, poseReady, right, left }) {
  if (!start.pending) return false;
  if (!allowed || !visible) { cancelXRFlightStart(start); return false; }
  if (!ready) return false;
  if (!poseReady) {
    if (start.seenPose) cancelXRFlightStart(start);
    return false;
  }
  start.seenPose = true;
  if (!right) {
    if (start.seenRight) cancelXRFlightStart(start);
    return false;
  }
  start.seenRight = true;
  if (!neutralXRGamepad(right.gamepad) || (left && !neutralXRGamepad(left.gamepad))) return false;
  cancelXRFlightStart(start);
  return true;
}
