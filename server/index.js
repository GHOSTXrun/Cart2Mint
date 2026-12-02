import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detailSlug } from '../cartridges/catalog.js';
import { createApi, isApiPath } from './api.js';
import { getSettings } from './settings.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist-home');
const address = '127.0.0.1';
const port = Number(process.env.PORT || 46345);
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2',
};
const api = await createApi(getSettings(process.env, root));

async function serve(req, res) {
  if (isApiPath(req.url)) return api.handler(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let file = resolve(output, detailSlug(path) ? './cartridge/index.html' : '.' + path);
    const inside = relative(output, file);
    if (inside.startsWith('..') || inside.includes(':') || inside.includes('\u0000')) throw new Error('invalid file');
    if ((await stat(file)).isDirectory()) {
      if (!path.endsWith('/')) {
        res.writeHead(308, { Location: new URL(req.url, 'http://localhost').pathname + '/' + new URL(req.url, 'http://localhost').search }).end();
        return;
      }
      file = join(file, 'index.html');
    }
    const contents = await readFile(file);
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Content-Length': contents.length, 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': file.includes(join(output, 'assets')) ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Robots-Tag': 'noindex, nofollow',
    });
    res.end(req.method === 'HEAD' ? undefined : contents);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Page not found');
  }
}

const server = createServer(serve);
server.requestTimeout = 40_000;
server.listen(port, address, () => console.log(`CARTRIDGE preview at http://${address}:${port}/`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => { api.close(); }));
}
