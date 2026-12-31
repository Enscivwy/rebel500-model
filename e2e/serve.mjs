// Serves the production build for the browser tests: static files, with a 404
// for anything missing (so the app can tell real model files from absent ones),
// and index.html for page routes.
//
// The e2e build leaves public/models out (see the `e2e` build configuration), so
// the tests run on the small fixture. E2E_REAL_MODEL=1 serves the real export
// straight from public/models instead, for targeted checks against it.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const ROOT = process.env.DIST ?? join(import.meta.dirname, '..', 'dist', 'rebel500-workbench', 'browser');
const PORT = Number(process.env.PORT ?? 4310);
const REAL_MODELS = process.env.E2E_REAL_MODEL === '1' ? join(import.meta.dirname, '..', 'public', 'models') : null;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.csv': 'text/csv',
};

createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname));
  const fromModels = REAL_MODELS !== null && path.startsWith('/models/');
  const root = fromModels ? REAL_MODELS : ROOT;
  let file = fromModels ? join(REAL_MODELS, path.slice('/models/'.length)) : join(ROOT, path);
  if (!file.startsWith(root)) {
    response.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    if (extname(path) === '') file = join(ROOT, 'index.html');
    else {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
  }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}).listen(PORT, '127.0.0.1', () => console.log(`Serving ${ROOT} on http://127.0.0.1:${PORT}`));
