/** Serves a build the way GitHub Pages does: under /math-hq/, with a plain 404 for anything that is not a file. */
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
export function serve(dir: string, port: number): Promise<() => void> {
  let release = 0;
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    // Lets one test publish a "new release" and check what an open page does about it.
    if (path === '/__release') { release++; res.end(String(release)); return; }
    const rel = normalize(path.replace(/^\/math-hq\/?/, '/')), file = join(dir, rel.endsWith('/') ? `${rel}index.html` : rel);
    try {
      if (!path.startsWith('/math-hq/') || !file.startsWith(dir) || !statSync(file).isFile()) throw new Error('missing');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=0' });
      if (release && rel === '/sw.js') res.end(readFileSync(file, 'utf8').replace(/(const CACHE = 'math-hq-)/, `$1r${release}-`)); else createReadStream(file).pipe(res);
    } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); }
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(() => { server.close(); server.closeAllConnections(); })));
}
