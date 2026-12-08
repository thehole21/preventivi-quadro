import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./dist', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const requested = resolve(root, '.' + pathname);
    if (requested !== root && !requested.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    const match = await stat(requested).catch(() => null);
    const file = match?.isFile() ? requested : extname(pathname) ? null : resolve(root, 'index.html');
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    const info = await stat(file);
    res.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': pathname.startsWith('/assets/') && /-[\w-]{8,}\.(js|css)$/.test(pathname) ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Richiesta non valida o build non disponibile. Esegui npm run build.');
  }
}).listen(Number(process.env.PORT ?? 4174), process.env.HOST ?? '127.0.0.1', () => {
  console.log('JoFa Studio Lab in ascolto');
});
