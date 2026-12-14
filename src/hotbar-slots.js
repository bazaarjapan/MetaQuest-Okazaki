const count = 10;

// The cloud library is dense and ordered by upload time. The numbered boxes
// are a layout preference. Never use the stored IDs to fetch or authorize a file.
export function createHotbarSlots(storage) {
  let key = null, saved = [];
  function read({ userId, worldId, ownAssets, canEdit }) {
    const slots = Array(count).fill(null);
    if (!canEdit || !userId || !worldId) return slots;
    const next = `okazaki-hotbar-v1:${worldId}:${userId}`;
    if (next !== key) {
      key = next;
      saved = [];
      try {
        const ids = JSON.parse(storage?.getItem(key) ?? "null");
        if (Array.isArray(ids) && ids.length === count) saved = ids;
      } catch { /* A local preference must never block access to cloud files. */ }
    }
    const remaining = new Map(ownAssets.map(asset => [asset.id, asset]));
    saved.forEach((id, index) => {
      if (remaining.has(id)) {
        slots[index] = remaining.get(id);
        remaining.delete(id);
      }
    });
    for (const asset of remaining.values()) {
      const empty = slots.indexOf(null);
      if (empty < 0) break;
      slots[empty] = asset;
    }
    return slots;
  }

  function assign(state, assetId, start) {
    const slots = read(state);
    const index = slots.findIndex(asset => asset?.id === assetId);
    if (index < 0) return;
    const asset = slots[index];
    slots[index] = null;
    // Continue rightwards for multi-file picks, wrapping past the 0 key.
    for (let offset = 0; offset < count; offset++) {
      const target = (start + offset) % count;
      if (slots[target]) continue;
      slots[target] = asset;
      saved = slots.map(item => item?.id ?? null);
      try { storage?.setItem(key, JSON.stringify(saved)); }
      catch { /* Use this session's layout if storage is disabled or full. */ }
      return;
    }
  }
  return { read, assign };
}
