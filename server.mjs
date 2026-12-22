// Static demo server. Deliberately serve only the bundled frontend assets.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const files = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['style.css', 'text/css; charset=utf-8'],
  ['app.js', 'text/javascript; charset=utf-8'],
  ['data.js', 'text/javascript; charset=utf-8'],
  ['OFL.txt', 'text/plain; charset=utf-8'],
  ['DMSans_400Regular.ttf', 'font/ttf'],
  ['DMSans_700Bold.ttf', 'font/ttf']
]);

export function createDemoServer() {
  return createServer((req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const path = req.url.split('?')[0];
    const name = path === '/' ? 'index.html' : path.slice(1);
    if (!path.startsWith('/') || !files.has(name)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const data = readFileSync(new URL('./public/' + name, import.meta.url));
      res.writeHead(200, {
        'Content-Type': files.get(name),
        'Content-Length': data.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }).end(req.method === 'HEAD' ? undefined : data);
    } catch {
      res.writeHead(500).end('Missing demo asset');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const server = createDemoServer();
  server.listen(port, '127.0.0.1', () => {
    console.log('Cue demo at http://127.0.0.1:' + server.address().port);
  });
}
