import { validatePlacement } from './placement.js';
import { findXRLanding } from './xr-ground.js';

// A one-metre standing footprint. Full coverage and projected building checks
// reuse the same trusted terrain validation as STL placement (no guessed floor).
const feet = new Float32Array([-.5,0,-.5,.5,0,-.5,.5,0,.5, -.5,0,-.5,.5,0,.5,-.5,0,.5]);

// Each student owns one point per ring. Even if devices have loaded different
// tiles, alternative points stay at least two metres apart across rings.
export function findGatherLanding(box, slot, count, getEnvironment, occupied, sample) {
  if (!Number.isInteger(count) || count < 1 || count > 30 || !Number.isInteger(slot) || slot < 0 || slot >= count ||
      ![box?.min, box?.max].every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) ||
      box.min.some((n, i) => n > box.max[i])) return null;
  const center = box.min.map((n, i) => (n + box.max[i]) / 2);
  const obstacles = occupied.map(({ min, max }) => ({
    min: { x: min[0], z: min[2] }, max: { x: max[0], z: max[2] },
  }));
  const radius = Math.max(3, Math.hypot(box.max[0]-box.min[0], box.max[2]-box.min[2]) / 2 + 2,
    count > 1 ? 1 / Math.sin(Math.PI / count) : 0);
  for (let ring = 0; ring < 8; ring++) {
    const angle = 2 * Math.PI * slot / count + ring * Math.PI * (3 - Math.sqrt(5));
    const x = center[0] + Math.sin(angle) * (radius + ring * 2);
    const z = center[2] + Math.cos(angle) * (radius + ring * 2);
    const floor = findXRLanding(x, z, getEnvironment, sample, obstacles);
    if (floor !== null) return { feet: [x, floor, z], center };
  }
  return null;
}
export function findWorkLanding(box, viewer, getEnvironment, occupied=[]) {
  const cx=(box.min.x+box.max.x)/2,cz=(box.min.z+box.max.z)/2;
  for(const gap of [2,4,8,12]) {
    const candidates=[[box.min.x-gap,cz],[box.max.x+gap,cz],[cx,box.min.z-gap],[cx,box.max.z+gap],
      [box.min.x-gap,box.min.z-gap],[box.max.x+gap,box.min.z-gap],[box.min.x-gap,box.max.z+gap],[box.max.x+gap,box.max.z+gap]];
    candidates.sort((a,b)=>Math.hypot(a[0]-viewer.x,a[1]-viewer.z)-Math.hypot(b[0]-viewer.x,b[1]-viewer.z));
    for(const [x,z] of candidates) {
      if(occupied.some(b=>x+.5>=b.min.x && x-.5<=b.max.x && z+.5>=b.min.z && z-.5<=b.max.z))continue;
      const candidate={positions:feet,position:[x,0,z],rotation:[0,0,0],scale:[1,1,1]};
      const result=validatePlacement(candidate,getEnvironment(candidate));
      if(result.valid)return result.position;
    }
  }
  return null;
}
