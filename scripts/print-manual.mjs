// Regenerate the published manual with the local Chrome/Chromium print engine.
// Run: node scripts/print-manual.mjs [path-to-chrome]
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const manualDir = join(publicDir, 'manual');
const chrome = process.argv[2] || ({
  win32: join(process.env.ProgramFiles || 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe'),
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
}[process.platform] || 'google-chrome');
const html = await readFile(join(manualDir, 'index.html'), 'utf8');
const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
if (!canonical) throw new Error('Manual canonical URL is missing.');

// Keep chapter links as in-document destinations and resolve site links against
// the published manual, so distributing the PDF never exposes the build host.
const printable = html.replace(/(<a\b[^>]*?\bhref=")(\/[^"]*)"/gu,
  (_, prefix, href) => prefix + new URL(href, canonical).href + '"');
const types = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/manual/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(printable);
    return;
  }
  const file = basename(path);
  const type = types[extname(file)];
  try {
    if (!type || (path !== '/manual/' + file && path !== '/favicon.svg')) throw Error();
    const data = await readFile(join(path === '/favicon.svg' ? publicDir : manualDir, file));
    res.writeHead(200, { 'Content-Type': type }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
const scratch = await mkdtemp(join(tmpdir(), 'okazaki-manual-'));
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const output = join(scratch, 'manual.pdf');
  await promisify(execFile)(chrome, ['--headless', '--disable-extensions', '--disable-background-networking',
    '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + join(scratch, 'profile'),
    '--no-pdf-header-footer', '--print-to-pdf=' + output, 'http://127.0.0.1:' + server.address().port + '/manual/'],
    { windowsHide: true, timeout: 120000 });
  const target = join(manualDir, 'okazaki-webxr-manual.pdf');
  await copyFile(output, target);
  console.log(target);
} finally {
  server.close();
  await rm(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
}
