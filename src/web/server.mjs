import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/src/styles.css', ['src/styles.css', 'text/css; charset=utf-8']],
  ['/src/app.js', ['src/app.js', 'text/javascript; charset=utf-8']],
  ['/src/data.js', ['src/data.js', 'text/javascript; charset=utf-8']],
]);

const port = Number(process.env.PORT ?? 4173);
createServer(async (request, response) => {
  const url = URL.parse(request.url, 'http://localhost');
  if (!url) {
    response.writeHead(400).end('Invalid request URL');
    return;
  }
  const file = files.get(url.pathname);
  if (!file) {
    response.writeHead(404).end('Page not found');
    return;
  }

  try {
    const [name, contentType] = file;
    const body = await readFile(new URL('public/' + name, import.meta.url));
    response.writeHead(200, { 'Content-Type': contentType }).end(body);
  } catch {
    response.writeHead(500).end('Unable to open the page');
  }
}).listen(port, '127.0.0.1', () => console.log(`Expense Tracking is running at http://localhost:${port}`));
