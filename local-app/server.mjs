import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync,
  readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defaultState, importSettings } from '../extension/state.js';

const host = '127.0.0.1';
const port = Number(process.argv[2] ?? 17382);
const dataDirectory = process.argv[3];
if (!Number.isInteger(port) || port < 1024 || port > 65535 || !dataDirectory) {
  throw new Error('Usage: node server.mjs PORT DATA_DIRECTORY (port 1024–65535)');
}
process.umask(0o077);
const origin = `http://${host}:${port}`;
const settingsFile = join(dataDirectory, 'settings.json');
const backups = join(dataDirectory, 'backups');
mkdirSync(backups, { recursive: true, mode: 0o700 });

function atomicWrite(path, body) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  const descriptor = openSync(temporary, 'wx', 0o600);
  try {
    try {
      writeFileSync(descriptor, body);
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
    renameSync(temporary, path);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

function snapshot(value) {
  const body = Buffer.from(JSON.stringify(value));
  return { body, gzip: gzipSync(body, { level: 1 }),
    tag: '"' + createHash('sha256').update(body).digest('hex') + '"' };
}

function backup(state) {
  const stamp = new Date().toISOString().replaceAll(':', '-');
  atomicWrite(join(backups, `${stamp}-${randomUUID()}.json`), state.body);
  const versions = readdirSync(backups).filter(name =>
    /^\d{4}-\d{2}-\d{2}T[\d.-]+Z-[\da-f-]{36}\.json$/.test(name)).sort();
  for (const old of versions.slice(0, -25)) {
    try {
      unlinkSync(join(backups, old));
    } catch (error) {
      console.error('Could not rotate backup:', error.message);
    }
  }
}

let current = snapshot(existsSync(settingsFile)
  ? importSettings(readFileSync(settingsFile, 'utf8')) : defaultState());
if (!existsSync(settingsFile)) atomicWrite(settingsFile, current.body);
if (!readdirSync(backups).some(name => name.endsWith('.json'))) backup(current);

const assets = new Map();
for (const name of [
  'start.html', 'start.css', 'start.js', 'start-page-icon.png', 'images.js', 'layout.js',
  'layout-editor.js', 'materials.js', 'safari-bookmarks.js', 'spatial.js', 'state.js', 'store.js'
]) {
  const location = name === 'store.js' ? './store.js' : `../extension/${name}`;
  const body = readFileSync(new URL(location, import.meta.url));
  const type = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
    css: 'text/css; charset=utf-8', png: 'image/png' }[name.split('.').at(-1)];
  assets.set('/' + name, { body, type });
}
assets.set('/', assets.get('/start.html'));
assets.set('/favicon.ico', assets.get('/start-page-icon.png'));

const server = createServer(async (request, response) => {
  const send = (status, body, headers = {}) => {
    response.writeHead(status, {
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      ...headers
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  };
  if (request.headers.host !== `${host}:${port}`) return send(421);
  const path = request.url.split('?')[0];
  if (path === '/api/settings') {
    const source = request.headers.origin;
    if (request.headers['x-start-page'] !== '1' || (source && source !== origin) ||
        request.headers['sec-fetch-site'] === 'cross-site') return send(403);
    if (request.method === 'GET') {
      const headers = { ETag: current.tag, Vary: 'Accept-Encoding' };
      if (request.headers['if-none-match'] === current.tag) return send(304, undefined, headers);
      const gzip = /(?:^|,\s*)gzip(?:\s*,|$)/i.test(request.headers['accept-encoding'] ?? '');
      return send(200, gzip ? current.gzip : current.body, {
        ...headers, 'Content-Type': 'application/json',
        ...(gzip && { 'Content-Encoding': 'gzip' })
      });
    }
    if (request.method !== 'PUT') return send(405);
    if (source !== origin) return send(403);
    if (request.headers['content-type'] !== 'application/json') return send(415);
    const length = Number(request.headers['content-length']);
    if (!Number.isSafeInteger(length) || length < 1) return send(411);
    if (length > 64 * 1024 * 1024) return send(413);
    let next;
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      next = snapshot(importSettings(Buffer.concat(chunks).toString('utf8')));
    } catch {
      return send(400);
    }
    if (request.headers['if-match'] !== current.tag) return send(412);
    if (next.tag !== current.tag) {
      try {
        backup(current);
        atomicWrite(settingsFile, next.body);
        current = next;
      } catch (error) {
        console.error('Could not save settings:', error.message);
        return send(500);
      }
    }
    return send(204, undefined, { ETag: current.tag });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return send(405);
  const asset = assets.get(path);
  if (!asset) return send(404);
  return send(200, asset.body, {
    'Content-Type': asset.type,
    'Content-Length': asset.body.length,
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https: http:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  });
});
server.requestTimeout = 15000;
server.listen(port, host, () => console.log(`Custom Start Page listening on ${origin}`));
