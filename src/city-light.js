import { DirectionalLight, HemisphereLight, PCFSoftShadowMap, Vector3 } from 'three';
import { cityFogRange } from './city-atmosphere.js';

export function shadowSize(quality, game, xr) {
  if (quality === 'performance' || (!game && quality !== 'high')) return 0;
  return game && (xr || quality === 'balanced') ? 1024 : 2048;
}

// Keep a single sun. Moving both ends of the light preserves the direction
// across the whole city. The light-space grid stays fixed while walking.
export function createCityLight(scene, renderer) {
  const sky = new HemisphereLight(), sun = new DirectionalLight();
  scene.add(sky, sun, sun.target);
  const shadow = sun.shadow, map = renderer.shadowMap;
  map.type = PCFSoftShadowMap;
  map.autoUpdate = false;
  sun.castShadow = true;
  const direction = new Vector3(), right = new Vector3(), up = new Vector3();
  const center = new Vector3(), anchor = new Vector3();
  let mode, lastRevision, lastUpdate = -Infinity, dirty = true, aerial = false;
  function invalidate() { dirty = true; }

  function update({position, quality, game, xr, evening, radius, time, buildingRevision}) {
    const size = shadowSize(quality, game, xr);
    // Avoid alternating between two shadow scales as the headset moves.
    aerial = game && position.y > (aerial ? 150 : 175);
    const half = !game ? 480 : aerial ? 760 : xr ? 216 : quality === 'high' ? 420 : 305;
    const key = `${game}:${size}:${half}:${evening}:${radius}`;
    const changed = key !== mode;
    if (changed) {
      mode = key;
      map.enabled = Boolean(size);
      if (shadow.map && size !== shadow.mapSize.x) {
        shadow.map.dispose();
        shadow.map = null;
      }
      if (size) shadow.mapSize.set(size, size);
      Object.assign(shadow.camera, {left: -half, right: half, top: half, bottom: -half,
        near: 1, far: game ? 2400 : 1100});
      shadow.camera.updateProjectionMatrix();
      shadow.bias = game ? -.00005 : -.0004;
      shadow.normalBias = game ? .18 : .5;
      shadow.intensity = game ? .87 : 1;
      sky.color.set(evening ? 0xffd8bd : 0xd7edff);
      sky.groundColor.set(evening ? 0x695e80 : 0x8a8978);
      sky.intensity = evening ? 1.4 : 1.7;
      sun.color.set(evening ? 0xffad6d : 0xffe7bf);
      sun.intensity = evening ? 2 : 2.3;
      direction.set(evening ? -380 : -280, evening ? 100 : 330, 150);
      if (game) {
        sky.color.set(evening ? 0xcac8ed : 0xc8e2ff);
        sky.groundColor.set(evening ? 0x806779 : 0x989286);
        sky.intensity = evening ? 1.45 : 1.82;
        sun.color.set(evening ? 0xffa15d : 0xfff0d9);
        sun.intensity = evening ? 3.05 : 2.88;
        direction.setLength(1200);
        right.crossVectors(sun.up, direction).normalize();
        up.crossVectors(direction, right).normalize();
      } else {
        Object.assign(scene.fog, cityFogRange(radius, evening));
      }
    }
    if (game) {
      // At street level soften distant low-detail blocks. Lift the haze with
      // the viewpoint so the aerial inspection presets can still see ground.
      const altitude = Math.max(0, position.y - 20);
      scene.fog.near = (evening ? 12 : 25) + altitude * .68;
      scene.fog.far = (evening ? 590 : 790) + altitude * 2.1;
    }
    if (game && buildingRevision !== lastRevision) { lastRevision = buildingRevision; dirty = true; }
    const distance = game ? position.distanceTo(center) : 0;
    if (!changed && (!size || (!dirty && distance < 32))) return;
    // Coalesce separate arrivals of streamed buildings and roofs. Refresh
    // immediately on teleport, time, quality or presentation changes.
    if (!changed && distance < half*.5 && time >= lastUpdate && time-lastUpdate < 400) return;
    center.copy(position);
    anchor.set(0, 0, 0);
    if (game && size) {
      const step = 2 * half / size;
      anchor.copy(center);
      for (const axis of [right, up]) {
        const projected = center.dot(axis);
        anchor.addScaledVector(axis, Math.round(projected/step)*step-projected);
      }
    }
    sun.target.position.copy(anchor);
    sun.position.copy(anchor).add(direction);
    map.needsUpdate = map.enabled;
    lastUpdate = time;
    dirty = false;
  }
  return { update, invalidate, sun };
}
