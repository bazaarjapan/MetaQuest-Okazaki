import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import config from '../cloudflare.config.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const cf = fileURLToPath(new URL('bin/cf', import.meta.resolve('cf/package.json')));
const run = promisify(execFile);

async function list(...args) {
  // Launch the pinned CLI directly, including on Windows. cf manages its own login.
  const { stdout } = await run(process.execPath, [cf, ...args], {
    cwd: root, windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: config.accountId, CI: 'true' },
  });
  const items = JSON.parse(stdout);
  if (!Array.isArray(items)) throw Error('Unexpected cf list output');
  return items;
}

export async function cloudflareInfo(read = list) {
  const zones = await read('zones', 'list', '--name', 'gigach.net', '--account-id', config.accountId);
  const workers = [];
  const perPage = 20;
  for (let page = 1; ; page++) {
    const rows = await read('workers', 'list', '--page', String(page), '--per-page', String(perPage));
    workers.push(...rows);
    if (rows.length < perPage) break;
  }
  const matches = workers.filter(w => /okazaki|metaquest/i.test(w.name));
  const target = matches.find(w => w.name === config.worker.name);
  return {
    ZONE: zones.map(z => ({ id: z.id, name: z.name, status: z.status, account: z.account.id })),
    MATCHING_WORKERS: matches.map(w => ({ id: w.id, name: w.name })),
    MATCHING_DOMAINS: workers.flatMap(w => (w.references?.domains ?? [])
      .filter(d => config.worker.domains.includes(d.hostname))
      .map(d => ({ hostname: d.hostname, id: d.id, service: w.name }))),
    WORKERS_SUBDOMAIN: target?.subdomain?.url ?? null,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const info = await cloudflareInfo();
    for (const [name, value] of Object.entries(info)) console.log(name, JSON.stringify(value));
  } catch {
    console.error('Cloudflare lookup failed. Check cf auth whoami and permissions for zones and Workers.');
    process.exitCode = 1;
  }
}
