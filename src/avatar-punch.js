export const avatarPunchCooldownMs = 800;
export const avatarFlinchCooldownMs = 1300;

const reach = 2;
const maxHeight = 1.15;
const frontCone = Math.cos(55 * Math.PI / 180);
const avatarIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function validAvatarPunchTargetId(value) {
  return typeof value === "string" && avatarIdPattern.test(value);
}

export function avatarPunchDistanceSquared(attacker, target) {
  const [x, y, z] = attacker.position;
  const [tx, ty, tz] = target.position;
  const dx = tx - x, dy = ty - y, dz = tz - z;
  const flatSquared = dx * dx + dz * dz;
  const distanceSquared = flatSquared + dy * dy;
  if (flatSquared < .0025 || distanceSquared > reach * reach || Math.abs(dy) > maxHeight) return Infinity;
  const forward = -Math.sin(attacker.yaw) * dx - Math.cos(attacker.yaw) * dz;
  return forward >= frontCone * Math.sqrt(flatSquared) ? distanceSquared : Infinity;
}
