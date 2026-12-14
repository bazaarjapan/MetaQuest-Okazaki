// The origin of a normalized STL sits at its base. A surface hit places that
// origin at the selected point. An empty ray puts it within easy reach.
export function stlTarget(raycaster, roots) {
  const meshes = [];
  for (const root of roots) {
    if (!root || root.visible === false) continue;
    root.traverseVisible(object => {
      if (object.isMesh && !object.userData.isDraft) meshes.push(object);
    });
  }
  const surface = raycaster.intersectObjects(meshes, false)[0];
  return surface ?? { point: raycaster.ray.at(5, raycaster.ray.origin.clone()), object: null };
}
