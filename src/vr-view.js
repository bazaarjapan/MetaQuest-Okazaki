import * as THREE from "three";

// The first XR entry in a joined school world is also a resume. Using only a
// prior XR session flag would reset drone/mobile users to the station default.
export function resolveXREntryView(mode, hasVRResume, restoredWorld, captureCreative, captureDesktop) {
  if (mode === "creative") return captureCreative();
  return hasVRResume || restoredWorld ? captureDesktop() : null;
}

// A newly restored/queued view must survive exit before the next XR frame.
// Otherwise a stale last frame would overwrite the teacher's checkpoint pose.
export function resolveXRExitView(pendingView, lastView, captureFallback) {
  return pendingView ?? lastView ?? captureFallback();
}

export function captureView(camera) {
  camera.updateWorldMatrix(true, false);
  return {
    position: camera.getWorldPosition(new THREE.Vector3()).toArray(),
    quaternion: camera.getWorldQuaternion(new THREE.Quaternion()).toArray(),
  };
}

export function captureXRView(rig, transform) {
  // Use the physical viewer centre for both save and resume. The renderer's
  // stereo-union camera can have a frustum offset and must not accumulate it.
  rig.updateWorldMatrix(true, false);
  const position = new THREE.Vector3(transform.position.x, transform.position.y, transform.position.z);
  const orientation = new THREE.Quaternion(transform.orientation.x,
    transform.orientation.y, transform.orientation.z, transform.orientation.w);
  return {
    position: rig.localToWorld(position).toArray(),
    quaternion: rig.getWorldQuaternion(new THREE.Quaternion()).multiply(orientation).toArray(),
  };
}

// Keep the same physical reference point throughout a peer's movement stream.
// A checkpoint or XR entry always aligns the current head and starts a new reference.
export function alignSharedXRView(rig, pendingView, previousHead, head) {
  const origin = previousHead && (!pendingView || pendingView.fromAccountPeer) ? previousHead : head;
  if (origin !== head) {
    const distance = Math.hypot(head.position.x - origin.position.x, head.position.y - origin.position.y,
      head.position.z - origin.position.z);
    const a = origin.orientation, b = head.orientation;
    const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
    if (distance > .05 || dot < Math.cos(.08 / 2)) return null;
  }
  if (pendingView) alignRigToView(rig, pendingView, origin);
  return origin;
}

// Correct yaw and translation only. Never rotate the physical world in pitch
// or roll to force a previously saved head tilt onto a returning VR wearer.
export function alignRigToView(rig, view, transform) {
  const localPosition = new THREE.Vector3(transform.position.x, transform.position.y, transform.position.z);
  const localOrientation = new THREE.Quaternion(transform.orientation.x,
    transform.orientation.y, transform.orientation.z, transform.orientation.w);
  const desiredOrientation = new THREE.Quaternion().fromArray(view.quaternion);
  const localYaw = new THREE.Euler().setFromQuaternion(localOrientation, "YXZ").y;
  const desiredYaw = new THREE.Euler().setFromQuaternion(desiredOrientation, "YXZ").y;
  rig.rotation.set(0, desiredYaw - localYaw, 0);
  rig.position.fromArray(view.position).sub(localPosition.applyQuaternion(rig.quaternion));
  rig.updateMatrixWorld(true);
}
