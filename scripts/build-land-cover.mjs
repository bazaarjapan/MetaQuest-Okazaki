// Material weights, not elevation or a new survey. The game maps and the
// checked-in GSI aerial tiles have identical north-up UV rectangles.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { coverAtlas, coverRegion } from '../src/land-cover.js';

const root = new URL('../public/', import.meta.url);
const manifest = async name => JSON.parse(await readFile(new URL(name, root), 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const { width, height, tileSize } = coverAtlas;
const data = Buffer.alloc(width * height * 3);
const contrast = new Float32Array(width * coverAtlas.core[1]);
const quantize = x => Math.round(Math.min(1, Math.max(0, x)) * 15) * 17;

async function add(file, sha, [x, y, w, h]) {
  const bytes = await readFile(new URL(file, root));
  assert.equal(hash(bytes), sha, file);
  const {data: rgb, info} = await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject: true});
  assert.deepEqual([info.width, info.height, info.channels], [w*4, h*4, 3]);
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    let green = 0, light = 0, soil = 0, lo = 255, hi = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const p = ((row*4+j)*info.width + col*4+i)*3;
      const r = rgb[p], g = rgb[p+1], b = rgb[p+2];
      // Relative chroma keeps dark trees distinct from blue-grey roofs.
      const brightness = (r + 2*g + b) / 4;
      lo = Math.min(lo, brightness);
      hi = Math.max(hi, brightness);
      green += Math.max(0, Math.min(1, (g - Math.max(r, b) - 2) / (5 + brightness*.08)));
      light += brightness / 255;
      soil += Math.max(0, Math.min(1, Math.min(r-g-4, g-b-3) / 13));
    }
    const dest = ((row+y)*width + col+x)*3;
    if (w === tileSize) contrast[dest/3] = hi-lo;
    data[dest] = quantize(green/16);
    data[dest+1] = quantize(light/16);
    data[dest+2] = quantize(soil/16);
  }
}

const terrain = await manifest('region/terrain.json');
assert.equal(terrain.tiles.length * tileSize ** 2, width * coverAtlas.core[1]);
for (const tile of terrain.tiles) {
  await add('region/' + tile.texture, tile.textureSha256, coverRegion(tile));
}
// Hazy hillside photography can be blue-grey even over continuous woodland.
// Only infer urban paving where there is nearby roof / street contrast.
// Work across tile boundaries, keeping the higher-resolution inset separate.
for (let i = 0; i < contrast.length; i++) {
  let sum = 0, count = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const index = i + width*dy + dx;
    if (index < 0 || index >= contrast.length || i%width+dx < 0 || i%width+dx >= width) continue;
    sum += contrast[index];
    count++;
  }
  const rural = quantize((93 - sum/count)/50);
  data[i*3] = Math.max(data[i*3], rural - data[i*3+2]);
}
const core = (await manifest('city/detail.json')).profiles.high;
await add('city/' + core.file, core.sha256, coverAtlas.core);
const output = await sharp(data, {raw: {width, height, channels: 3}}).webp({lossless: true}).toBuffer();
await writeFile(new URL('field/' + coverAtlas.file, root), output);
console.log({bytes: output.length, sha256: hash(output)});
