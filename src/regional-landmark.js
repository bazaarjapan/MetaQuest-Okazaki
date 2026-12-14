import { Box3, TextureLoader, Vector3 } from "three";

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

export async function loadRegionalModel(asset, budget, fetchImpl = fetch) {
  const { file, bytes: expected, sha256 } = asset;
  if (!/^[a-z0-9-]+\.glb$/.test(file) || !Number.isSafeInteger(expected) || expected < 20 || expected > budget.bytes)
    throw Error("Invalid landmark asset metadata");
  const response = await fetchImpl(`/station/${file}?v=${sha256}`, {
    credentials: "same-origin", redirect: "error", signal: AbortSignal.timeout(16000),
  });
  if (!response.ok || Number(response.headers.get("content-length")) > expected || !response.body)
    throw Error("Landmark asset is unavailable");
  const reader = response.body.getReader(), bytes = new Uint8Array(expected);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > expected) throw Error("Landmark asset exceeds its size budget");
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (offset !== expected) throw Error("Landmark asset size mismatch");
  const raw = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(raw, byte => byte.toString(16).padStart(2, "0")).join("") !== sha256)
    throw Error("Landmark asset hash mismatch");
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const loader = new GLTFLoader();
  loader.register(parser => {
    // HTML image loading uses img-src for the embedded blob URLs. The default
    // ImageBitmapLoader fetches those URLs under the stricter connect-src.
    parser.textureLoader = new TextureLoader(parser.options.manager);
    parser.textureLoader.setCrossOrigin(parser.options.crossOrigin);
    return { name: "regional-landmark-embedded-images" };
  });
  const { scene, parser } = await loader.parseAsync(bytes.buffer, "/station/");
  try {
    const textures = await Promise.all((parser.json.textures ?? []).map((_, index) => parser.getDependency("texture", index)));
    if (textures.some(texture => !texture?.image)) throw Error("Landmark textures are unavailable");
  } catch (error) {
    disposeModel(scene);
    throw error;
  }
  return scene;
}

export function createRegionalLandmark(scene, {
  asset, budget, position, yaw = 0, name, showDistance, hideDistance, validDimensions,
  load = () => loadRegionalModel(asset, budget), onVisibility = () => {},
}) {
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
      if (count !== asset.triangles || count > budget.triangles ||
          meshCount < 1 || meshCount > budget.meshes ||
          !validDimensions(dimensions))
        throw Error("Unexpected landmark model bounds or mesh budget");
      loaded.name = name;
      loaded.userData.stlPlacementSurface = true;
      loaded.position.fromArray(position);
      loaded.rotation.y = yaw;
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
    update(observer, enabled, time) {
      now = time;
      const distance = Math.hypot(observer.x - position[0], observer.z - position[2]);
      wanted = enabled && distance <= (wanted ? hideDistance : showDistance);
      syncVisibility();
      if (wanted && !model && status !== "loading" && now >= retryAt) void request();
    },
    getState: () => ({ status, visible, meshes, triangles, colorMaps, position: model?.position.toArray() ?? null }),
  };
}
