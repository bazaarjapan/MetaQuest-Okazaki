import { validFreePlacementOrigin } from "./placement.js";

// Convenience guards only: the Worker rechecks signed sessions and ownership.
export function workshopAccess(state) {
  const userId = typeof state?.user?.id === "string" ? state.user.id : null;
  const worldId = typeof state?.world?.id === "string" ? state.world.id : null;
  return { userId, worldId, canEdit: Boolean(userId && worldId && state.connection === "connected") };
}
export function canEditWorkshopObject(state, object) {
  const access = workshopAccess(state);
  return access.canEdit && Boolean(object && object.ownerId === access.userId);
}
// Disconnect/reconnect to the same IDs also invalidates pending async results.
export function createWorkshopScope() {
  let generation = 0, key = "";
  return {
    update(state) {
      const access = workshopAccess(state);
      const next = access.canEdit ? `${access.userId}\n${access.worldId}` : "";
      const changed = next !== key;
      if (changed) { key = next; generation++; }
      return { ...access, changed, generation };
    },
    capture() { return { generation, key }; },
    accepts(token) { return Boolean(key && token && token.generation === generation && token.key === key); },
  };
}
export function safeWorkshopTransform({ position, rotation, scale } = {}) {
  const vector = (value, check) => Array.isArray(value) && value.length === 3 && value.every(check);
  return validFreePlacementOrigin(position) &&
    vector(rotation, (v) => Number.isFinite(v) && Math.abs(v) <= Math.PI * 100) &&
    vector(scale, (v) => Number.isFinite(v) && v >= 1e-6 && Number.isFinite(Math.fround(v)));
}
export function sharedObjectOverlap(bounds, object) {
  const a = bounds, b = object?.bounds;
  if (!a || !b || ![a.min, a.max, b.min, b.max].every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) return false;
  // Reserve the footprint, even for flat models or vertically separated work.
  return [0, 2].every(axis => a.min[axis] <= b.max[axis] + 0.005 && a.max[axis] >= b.min[axis] - 0.005);
}

// The shared world keeps every placement. Limit only the geometry resident
// on this viewer's device, preserving access to all of their own creations.
export function nearbyCreations(objects, userId, view, budget) {
  const own = [], peers = [];
  for (const object of objects) {
    if (object.ownerId === userId) { own.push(object); continue; }
    const { min, max } = object.bounds;
    const dx = Math.max(min[0] - view.x, 0, view.x - max[0]);
    const dz = Math.max(min[2] - view.z, 0, view.z - max[2]);
    peers.push({ object, distance: dx * dx + dz * dz });
  }
  peers.sort((a,b) => a.distance - b.distance);
  for (const {object} of peers) {
    if (object.triangles > budget) continue;
    own.push(object);
    budget -= object.triangles;
  }
  return own;
}
