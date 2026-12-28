// Serves the built pages and the API from your own machine (`npm run start` and `start:live`).
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localSyncService } from '@expense/core/plaid/service.mjs';
import { handleApi } from './api/handler.mjs';

const root = fileURLToPath(new URL('out', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

async function asset(pathname) {
  const name = pathname === '/' ? '/index.html' : extname(pathname) ? pathname : pathname.replace(/\/$/, '') + '.html';
  const file = resolve(join(root, name));
  if (file.startsWith(root + sep)) {
    try {
      return new Response(await readFile(file), { headers: { 'Content-Type': types[extname(file)] || 'application/octet-stream' } });
    } catch (error) {
      if (!['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code)) throw error;
    }
  }
  return new Response(await readFile(join(root, '404.html')), { status: 404, headers: { 'Content-Type': types['.html'] } });
}

async function handle(incoming) {
  const url = new URL(incoming.url, 'http://127.0.0.1');
  if (!url.pathname.startsWith('/api/')) return asset(decodeURIComponent(url.pathname));
  const hasBody = !['GET', 'HEAD'].includes(incoming.method);
  const request = new Request(url, {
    method: incoming.method, headers: incoming.headers, ...(hasBody ? { body: incoming, duplex: 'half' } : {}),
  });
  return handleApi(request, { syncService: localSyncService });
}

const port = Number(process.env.PORT || 4173);
createServer(async (incoming, outgoing) => {
  const response = await handle(incoming).catch(() => new Response('Unable to serve the request.', { status: 500 }));
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log('Expense Tracking is running at http://127.0.0.1:' + port));
