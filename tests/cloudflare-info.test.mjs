import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudflareInfo } from '../scripts/cloudflare-info.mjs';
import config from '../cloudflare.config.ts';

test('cf resource summary includes the selected Worker on later pages without logging unrelated metadata', async () => {
  const pages = [];
  const info = await cloudflareInfo(async (...args) => {
    if (args[0] === 'zones') {
      assert.deepEqual(args, ['zones', 'list', '--name', 'gigach.net', '--account-id', config.accountId]);
      return [{ name: 'gigach.net', id: 'zone', status: 'active', account: { id: 'account' } }];
    }
    assert.deepEqual(args.slice(0, 3), ['workers', 'list', '--page']);
    pages.push(args[3]);
    if (args[3] === '1') return Array.from({length: 20}, (_, i) => ({ name: 'other-' + i }));
    return [{
      id: 'worker', name: config.worker.name, tags: ['internal'],
      references: { domains: [{ hostname: config.worker.domains[0], id: 'domain' }, { hostname: 'other.example' }] },
      subdomain: { url: 'https://test.example.workers.dev' },
    }];
  });
  assert.deepEqual(pages, ['1', '2']);
  assert.deepEqual(info, {
    ZONE: [{ name: 'gigach.net', id: 'zone', status: 'active', account: 'account' }],
    MATCHING_WORKERS: [{ id: 'worker', name: config.worker.name }],
    MATCHING_DOMAINS: [{ id: 'domain', hostname: config.worker.domains[0], service: config.worker.name }],
    WORKERS_SUBDOMAIN: 'https://test.example.workers.dev',
  });
});
