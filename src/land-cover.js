import { LinearFilter, Texture } from 'three';

// North-up GSI tiles. The regional mosaic is followed by the station inset.
// RGB stores estimated vegetation, brightness and bare soil, in linear units.
export const coverAtlas = Object.freeze({
  file: 'land-cover.webp', width: 896, height: 1216, tileSize: 64,
  core: Object.freeze([0, 704, 768, 512]),
  bytes: 603194, sha256: '7bbee6eaf51e58161c8777451c0475e9b365c6aec8116fb370b7d15389322571',
});

export function coverRegion({zoom, x, y}) {
  if (zoom !== 14 || !Number.isInteger(x) || !Number.isInteger(y) ||
      x < 14431 || x > 14444 || y < 6487 || y > 6497) return null;
  const s = coverAtlas.tileSize;
  return [(x - 14431) * s, (y - 6487) * s, s, s];
}

// Near-field meshes renormalise a subrectangle of the parent's original UVs.
// Remap those UVs before sampling, so detail loading never shifts the ground.
export function coverTransform(box, [u0, v0, u1, v1] = [0, 0, 1, 1]) {
  if (!box) return [0, 0, 0, 0];
  const [x, y, w, h] = box;
  return [x + w*u0, y + h*(1-v0), w*(u1-u0), -h*(v1-v0)];
}

export async function loadLandCover() {
  const response = await fetch(`/field/${coverAtlas.file}?v=${coverAtlas.sha256}`, {
    signal: AbortSignal.timeout(20000), redirect: 'error',
  });
  if (!response.ok) throw Error('Land cover unavailable');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== coverAtlas.bytes) throw Error('Invalid land cover size');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, c => c.toString(16).padStart(2, '0')).join('') !== coverAtlas.sha256)
    throw Error('Land cover hash mismatch');
  const bitmap = await createImageBitmap(new Blob([bytes], {type: 'image/webp'}),
    {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  if (bitmap.width !== coverAtlas.width || bitmap.height !== coverAtlas.height) {
    bitmap.close();
    throw Error('Invalid land cover dimensions');
  }
  const texture = new Texture(bitmap);
  texture.flipY = texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  texture.addEventListener('dispose', () => bitmap.close());
  return texture;
}
