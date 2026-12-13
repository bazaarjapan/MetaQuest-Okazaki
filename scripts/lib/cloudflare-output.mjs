import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// The Vite plugin keeps Worker code and deployment metadata outside public assets.
export const buildRoot = fileURLToPath(new URL('../../.cloudflare/output/v1/', import.meta.url));
export const workerRoot = join(buildRoot, 'workers', 'default');
export const assetRoot = join(workerRoot, 'assets');
