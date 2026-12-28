// Tiny local server for the browser test. Reachable from this computer only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = {
  '/': ['price-test/index.html', 'text/html'],
  '/page.js': ['price-test/page.js', 'text/javascript'],
  '/providers.js': ['price-test/providers.js', 'text/javascript'],
  '/local/securities.json': ['private/securities.json', 'application/json'],
  '/local/keys.json': ['private/keys.json', 'application/json'],
};

createServer(async (req, res) => {
  // Refuse other host names, so no website can reach the key file through this server.
  const allowed = ['localhost:5199', '127.0.0.1:5199'].includes(req.headers.host);
  const file = files[new URL(req.url, 'http://localhost').pathname];
  if (!allowed || !file) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(file[0]);
    res.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8`, 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(5199, '127.0.0.1', () => console.log('Open http://localhost:5199'));
