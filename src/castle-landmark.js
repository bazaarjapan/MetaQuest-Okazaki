import { Box3, TextureLoader, Vector3 } from "three";
import { castleAsset } from "./castle-asset.js";
import { castlePosition, castleYaw } from "./castle-site.js";

export const castleBudget = Object.freeze({ bytes: 4 * 1024 * 1024, triangles: 50000, meshes: 24 });
const showDistance = 650;
const hideDistance = 850;

function disposeModel(model) {
  const materials = new Set(), geometries = new Set(), textures = new Set();
  model.traverse(child => {
    if (!child.isMesh) return;
    geometries.add(child.geometry);
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
  textures.forEach(texture => {texture.dispose(); texture.image?.close?.();});
}

export async function loadCastleModel(fetchImpl = fetch) {
  const { file, bytes: expected, sha256 } = castleAsset;
  if (file !== "okazaki-castle.glb" || !Number.isSafeInteger(expected) || expected < 20 || expected > castleBudget.bytes)
    throw Error("Invalid castle asset metadata");
  const response = await fetchImpl(`/station/${file}?v=${sha256}`, {
    credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(16000),
  });
  if (!response.ok || Number(response.headers.get("content-length")) > expected || !response.body)
    throw Error("Castle asset is unavailable");
  const reader = response.body.getReader(), bytes = new Uint8Array(expected);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > expected) throw Error("Castle asset exceeds its size budget");
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (offset !== expected) throw Error("Castle asset size mismatch");
  const raw = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(raw, byte => byte.toString(16).padStart(2, "0")).join("") !== sha256)
    throw Error("Castle asset hash mismatch");
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const loader = new GLTFLoader();
  loader.register(parser => {
    // HTML image loading uses img-src for the embedded blob URLs. The default
    // ImageBitmapLoader fetches those URLs under the stricter connect-src.
    parser.textureLoader = new TextureLoader(parser.options.manager);
    parser.textureLoader.setCrossOrigin(parser.options.crossOrigin);
    return { name: "okazaki-castle-embedded-images" };
  });
  const { scene, parser } = await loader.parseAsync(bytes.buffer, "/station/");
  try {
    const textures = await Promise.all((parser.json.textures ?? []).map((_, index) => parser.getDependency("texture", index)));
    if (textures.some(texture => !texture?.image)) throw Error("Castle textures are unavailable");
  } catch (error) {
    disposeModel(scene);
    throw error;
  }
  return scene;
}

export function createCastleLandmark(scene, { load = loadCastleModel, onVisibility = () => {} } = {}) {
  let status = "idle", model = null, triangles = 0, meshes = 0, colorMaps = 0;
  let wanted = false, visible = false, retryAt = 0, now = 0;
  function syncVisibility() {
    if (!model || visible === wanted) return;
    model.visible = visible = wanted;
    onVisibility(visible);
  }
  async function request() {
    status = "loading";
    let loaded;
    try {
      loaded = await load();
      let count = 0, meshCount = 0;
      const maps = new Set();
      loaded.traverse(mesh => {
        if (!mesh.isMesh) return;
        const geometry = mesh.geometry;
        count += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
        meshCount++;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
          if (material.map?.image) maps.add(material.map);
      });
      const dimensions = new Box3().setFromObject(loaded).getSize(new Vector3());
      if (count !== castleAsset.triangles || count > castleBudget.triangles ||
          meshCount < 1 || meshCount > castleBudget.meshes ||
          !dimensions.toArray().every(value => Number.isFinite(value) && value > 10 && value < 70))
        throw Error("Unexpected castle model bounds or mesh budget");
      loaded.name = "okazaki-castle-landmark";
      loaded.position.fromArray(castlePosition);
      loaded.rotation.y = castleYaw;
      loaded.visible = false;
      scene.add(loaded);
      model = loaded; triangles = count; meshes = meshCount; colorMaps = maps.size;
      status = "ready";
      syncVisibility();
    } catch {
      if (loaded && !model) disposeModel(loaded);
      status = "unavailable";
      retryAt = now + 15000;
    }
  }
  return {
    update(position, enabled, time) {
      now = time;
      const distance = Math.hypot(position.x - castlePosition[0], position.z - castlePosition[2]);
      wanted = enabled && distance <= (wanted ? hideDistance : showDistance);
      syncVisibility();
      if (wanted && !model && status !== "loading" && now >= retryAt) void request();
    },
    getState: () => ({ status, visible, meshes, triangles, colorMaps, position: model?.position.toArray() ?? null }),
  };
}
