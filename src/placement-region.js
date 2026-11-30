import {createSurfaceIndex,placementContains,placementFootprint,placementIntersects,terrainCoversBox} from './placement.js';

// Read only trusted, fully loaded meshes. Missing nearby buildings must never
// mean "empty land" just because the renderer has not streamed them yet.
export function createRegionalPlacementEnvironment({getCore,getManifest,getMeshes}) {
  const indexes=new WeakMap();
  const index=mesh=>{
    if(!indexes.has(mesh.geometry))indexes.set(mesh.geometry,createSurfaceIndex(mesh.geometry.attributes.position.array,mesh.geometry.index?.array));
    return indexes.get(mesh.geometry);
  };
  return (candidate,{includeBuildings=true}={})=>{
    const core=getCore(),manifest=getManifest(),meshes=getMeshes();
    const terrainMeshes=[...core.terrainMeshes,...meshes.filter(m=>m.userData.regionType==='terrain')];
    const base={...core,obstacles:includeBuildings?core.obstacles:[],terrainMeshes};
    if(!candidate)return {...base,bounds:manifest?.bounds??core.bounds};
    try {
      const box=placementFootprint(candidate);
      if(placementContains(core.bounds,box)&&terrainCoversBox(core.terrain,box))return base;
      if(!manifest || !placementContains(manifest.bounds,box))return {...base,error:'Object is outside the editable region'};
      const needed=manifest.tiles.filter(t=>(includeBuildings||t.type==='terrain')&&placementIntersects(t.bounds,box));
      const resident=new Map(meshes.map(m=>[m.userData.regionTileId,m]));
      if(needed.some(t=>!resident.has(t.id)))return {...base,error:'Nearby placement surfaces are still loading'};
      const ground=[],obstacles=[];
      if(placementIntersects(core.bounds,box)){ground.push(core.terrain);obstacles.push(...base.obstacles);}
      for(const tile of needed)(tile.type==='terrain'?ground:obstacles).push(index(resident.get(tile.id)));
      return {terrain:ground,obstacles,bounds:manifest.bounds,terrainMeshes};
    }catch(error){return {...base,error:error.message};}
  };
}
