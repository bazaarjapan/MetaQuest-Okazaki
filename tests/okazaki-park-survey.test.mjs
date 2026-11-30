import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { prepareParkPlaceholder, supportsParkReplacement } from "../src/okazaki-park-survey.js";
import { setSurveyPlaceholderHidden } from "../src/region-survey.js";

test("the park replaces only the verified Otemon shell", async () => {
  const region = new URL("../public/region/", import.meta.url);
  const { tiles } = JSON.parse(await readFile(new URL("buildings.json", region), "utf8"));
  const gate = tiles.find(tile => tile.id === "b-0--8");
  const castle = tiles.find(tile => tile.id === "b-0--7");
  assert.equal(supportsParkReplacement([castle]), false);
  assert.equal(supportsParkReplacement([{ ...gate, sha256: "a".repeat(64) }]), false);
  assert.equal(supportsParkReplacement([gate, castle]), true);
  const file = Uint8Array.from(await readFile(new URL(gate.file, region)));
  const source = new Uint32Array(file.buffer, gate.indexOffset, gate.indices);
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(source, 1));
  const hidden = prepareParkPlaceholder(geometry, gate);
  assert.equal(hidden, 36);
  assert.deepEqual(geometry.index.array.slice(-hidden), source.slice(13108 * 3, 13120 * 3));
  setSurveyPlaceholderHidden(geometry, hidden, true);
  assert.equal(geometry.drawRange.count, gate.indices - hidden);
  setSurveyPlaceholderHidden(geometry, hidden, false);
  assert.equal(geometry.drawRange.count, gate.indices);
  geometry.dispose();
});
