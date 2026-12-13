import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import config from '../cloudflare.config.ts';
import { assetRoot, buildRoot, workerRoot } from './lib/cloudflare-output.mjs';

export async function checkProductionBuild(directory = assetRoot) {
  const files = [];
  async function walk(root) {
    for (const entry of await readdir(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(?:js|mjs|cjs|map)$/i.test(entry.name)) files.push(path);
    }
  }
  await walk(directory);
  assert.ok(files.some(path => /\.(?:js|mjs|cjs)$/i.test(path)),
    'No production JavaScript found. Run npm run build first.');
  for (const path of files) {
    const source = await readFile(path, 'utf8');
    assert.doesNotMatch(source, /iwer|testxr|__xrTestDevice/i,
      `XR development/emulation code must not ship: ${path}`);
  }
  return { passed: true, checkedJavaScriptFiles: files.length };
}

export async function checkCloudflareOutput() {
  const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
  const build = await readJson(join(buildRoot, 'config.json'));
  const worker = await readJson(join(workerRoot, 'worker.config.json'));
  assert.equal(build.settings.accountId, config.accountId);
  assert.equal(build.buildContext.mode, 'production');
  assert.equal(build.buildContext.isPreview, false);
  for (const field of ['name', 'compatibilityDate', 'workersDev', 'domains', 'assets', 'env', 'exports']) {
    assert.deepEqual(worker[field], config.worker[field], 'Unexpected prebuilt Worker ' + field);
  }
  assert.equal(worker.manifest.mainModule, 'index.js');
  const bundle = await readFile(join(workerRoot, 'bundle', 'index.js'), 'utf8');
  assert.match(bundle, /\bSchoolRoom\b/);
  assert.doesNotMatch(bundle, /__xrTestDevice|testxr/i, 'Development code in the Worker bundle');
  await Promise.all(['index.html', '_headers', 'city/manifest.json'].map(path =>
    readFile(join(assetRoot, path))));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) await checkCloudflareOutput();
  console.log(JSON.stringify(await checkProductionBuild(process.argv[2])));
}
