import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import config from "../cloudflare.config.ts";
const { worker } = config;
const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("school Worker uses dedicated resources and API-first routing, not a public R2 bucket", () => {
  assert.equal(worker.name, "okazaki-school-xr");
  assert.equal(worker.entrypoint, "worker/index.mjs");
  assert.equal(worker.compatibilityDate, "2026-09-29");
  assert.equal(worker.workersDev, true);
  assert.deepEqual(worker.domains, ["metaquest001.gigach.net"]);
  assert.deepEqual(worker.env.ASSETS, { type: "assets" });
  assert.deepEqual(worker.assets, { runWorkerFirst: ["/api/*"], notFoundHandling: "404-page" });
  assert.deepEqual(worker.env.DB, { type: "d1", name: "okazaki-school-worlds",
    id: "a6dae057-d386-42a8-b37e-1298ee4656e5" });
  assert.deepEqual(worker.env.STL_BUCKET, { type: "r2", name: "okazaki-school-assets" });
  assert.deepEqual(worker.env.SCHOOL_ROOMS, { type: "durable-object", worker: worker.name, exportName: "SchoolRoom" });
  assert.deepEqual(worker.exports, { SchoolRoom: { type: "durable-object", storage: "sqlite" } });
  assert.equal(worker.migrations, undefined, "Do not mix exports with legacy migrations");
});

test("the isolated SQL file importer has only the same D1 target and account as cf", async () => {
  const importer = JSON.parse(await readFile(new URL("../scripts/wrangler.d1.jsonc", import.meta.url), "utf8"));
  assert.deepEqual(importer, { account_id: config.accountId, d1_databases: [
    { binding: "DB", database_name: worker.env.DB.name, database_id: worker.env.DB.id }
  ] });
});

test("registered public Google client is configured but teacher allowlist stays server secret only", () => {
  const vars = Object.fromEntries(Object.entries(worker.env).filter(([, b]) => b.type === "text")
    .map(([key, b]) => [key, b.value]));
  assert.deepEqual(vars, { SINGLE_CLASSROOM: "true", APP_ORIGIN: "https://metaquest001.gigach.net",
    GOOGLE_CLIENT_ID: "995759572361-9ogma8658lvf8usle2o3ut47d8a1agjf.apps.googleusercontent.com" });
  assert.equal(worker.env.TEACHER_GOOGLE_SUBS, undefined);
  assert.equal(worker.env.TEACHER_GOOGLE_EMAILS, undefined);
});

test("local school gate pins its direct runtime dependencies and Worker check never publishes", () => {
  assert.equal(pkg.devDependencies.miniflare, "5.20260926.1-alpha");
  assert.equal(pkg.devDependencies.esbuild, "0.28.2");
  assert.equal(pkg.devDependencies.ws, "8.21.0");
  assert.equal(pkg.scripts["test:school-runtime"], "node scripts/verify-school-runtime.mjs");
  assert.ok(pkg.devDependencies.cf && pkg.devDependencies["@cloudflare/vite-plugin"]);
  assert.match(pkg.scripts.dev, /^cf dev -- --host 127\.0\.0\.1 /);
  assert.equal(pkg.scripts.build, "cf build");
  assert.equal(pkg.scripts["check:worker"], "tsc --noEmit && cf deploy --prebuilt --dry-run --no-provision");
  assert.equal(pkg.scripts.deploy, "cf deploy --prebuilt --no-provision");
});
