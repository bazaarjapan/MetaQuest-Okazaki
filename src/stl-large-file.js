import { parseSTL } from "./stl-model.js";
import { streamingReducer } from "./stl-reduction.js";

async function read(file, start, end) {
  const part = await file.slice(start, end).arrayBuffer();
  if (part.byteLength !== end - start) throw new Error("ファイルの読み込みが途中で止まりました。もう一度選んでください。");
  return new Uint8Array(part);
}

// Give each block its own header and use the same strict parser used on upload.
async function* binaryBlocks(file, active, report) {
  const step = 8192 * 50;
  for (let start = 84; start < file.size && active(); start += step) {
    const end = Math.min(file.size, start + step);
    const bytes = new Uint8Array(84 + end - start);
    new DataView(bytes.buffer).setUint32(80, (end - start) / 50, true);
    bytes.set(await read(file, start, end), 84);
    report(end);
    yield parseSTL(bytes);
  }
}

async function* asciiBlocks(file, active, report) {
  const decoder = new TextDecoder(), encoder = new TextEncoder(), step = 256 * 1024;
  let name, ended = false, tail = "", block = "", lines = 0;
  const flush = () => {
    const batch = parseSTL(encoder.encode("solid\n" + block + "endsolid"));
    block = "";
    return batch;
  };
  for (let start = 0; start < file.size && active(); start += step) {
    const end = Math.min(file.size, start + step);
    const bytes = await read(file, start, end);
    if (bytes.some(b => b > 126 || b < 32 && b !== 9 && b !== 10 && b !== 13)) throw new Error("Invalid STL data");
    const parts = (tail + decoder.decode(bytes)).split(/[\r\n]/);
    tail = end < file.size ? parts.pop() : "";
    if (tail.length > 1024) throw new Error("STL ASCII line is too long");
    for (const raw of parts) {
      if (raw.length > 1024) throw new Error("STL ASCII line is too long");
      const line = raw.trim();
      if (!line) continue;
      if (ended) throw new Error("STL trailing payload");
      if (name === undefined) {
        const first = /^solid(?:[ \t]+(.*))?$/i.exec(line);
        if (!first) throw new Error("Invalid STL header");
        name = first[1] ?? "";
        continue;
      }
      const last = /^endsolid(?:[ \t]+(.*))?$/i.exec(line);
      if (last) {
        if ((last[1] ?? "") !== name || lines) throw new Error("Invalid STL endsolid");
        ended = true;
        continue;
      }
      // Facets always have seven nonblank lines. Split only on a complete
      // boundary so that arbitrary whitespace and partial tokens can span reads.
      block += line + "\n";
      if (++lines === 7) {
        lines = 0;
        if (block.length >= step) yield flush();
      }
    }
    report(end);
  }
  if (!active()) return;
  if (!ended) throw new Error("STL endsolid marker is missing");
  if (block) yield flush();
}

// Bound memory by the block size and output mesh, independent of file size.
// A browser File is a snapshot. A changed or unreadable file aborts the import.
export async function convertLargeSTL(file, active, onProgress = () => {}) {
  const header = await read(file, 0, 84);
  const count = new DataView(header.buffer).getUint32(80, true);
  const blocks = 84 + count * 50 === file.size ? binaryBlocks : asciiBlocks;
  let triangles = 0, processed = 0, previous = -1;
  const bounds = { min: [Infinity,Infinity,Infinity], max: [-Infinity,-Infinity,-Infinity] };
  const report = bytes => {
    const percent = Math.floor(100 * bytes / (file.size * 2));
    if (percent !== previous && active()) onProgress(previous = percent);
  };
  for await (const batch of blocks(file, active, report)) {
    if (!active()) return null;
    triangles += batch.triangles;
    for (let i = 0; i < 3; i++) {
      bounds.min[i] = Math.min(bounds.min[i], batch.bounds.min[i]);
      bounds.max[i] = Math.max(bounds.max[i], batch.bounds.max[i]);
    }
  }
  if (!active()) return null;
  if (!triangles) throw new Error("STL contains no faces");
  const reducer = streamingReducer(bounds, triangles);
  for await (const batch of blocks(file, active, n => report(file.size + n))) {
    if (!active()) return null;
    reducer.append(batch.positions);
    processed += batch.triangles;
  }
  if (!active()) return null;
  if (processed !== triangles) throw new Error("ファイルが変更されました。もう一度選んでください。");
  return reducer.finish();
}
