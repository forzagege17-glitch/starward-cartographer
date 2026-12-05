// shoot.mjs — capture the entry screenshots with headless Chrome.
// Serves game/ on a local port, renders each ?scene= state at 1280x720,
// and writes PNGs to shots-raw/ for JPEG conversion. Screenshots are real
// renders of the game's own code, staged by game/src/shots.js.
//
// Run: node tools/shoot.mjs

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const entryRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const gameRoot = join(entryRoot, 'game');
const rawDir = join(entryRoot, 'shots-raw');
const chrome = join(entryRoot, '..', '..', 'chrome-headless-shell', 'linux-158.0.8127.36', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
const scenes = [
  { name: '1-cover', scene: 'cover' },
  { name: '2-scan', scene: 'scan' },
  { name: '3-station', scene: 'station' },
  { name: '4-victory', scene: 'victory' },
];
const seed = '20261206';

const contentTypes = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = createServer((request, response) => {
  let pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = resolve(join(gameRoot, normalize(pathname)));
  if (!file.startsWith(gameRoot + sep) && file !== gameRoot) {
    response.writeHead(403).end();
    return;
  }
  try {
    if (!statSync(file).isFile()) throw new Error('not a file');
  } catch {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'content-type': contentTypes[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  response.end(readFileSync(file));
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const port = server.address().port;
mkdirSync(rawDir, { recursive: true });

const execFileAsync = promisify(execFile);
for (const { name, scene } of scenes) {
  const url = `http://127.0.0.1:${port}/index.html?scene=${scene}&seed=${seed}`;
  const out = join(rawDir, `${name}.png`);
  await execFileAsync(chrome, [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--user-data-dir=/tmp/chrome-prof-shoot',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--window-size=1280,720',
    '--virtual-time-budget=4000',
    `--screenshot=${out}`,
    url,
  ], { timeout: 60000 });
  console.log(`shot ${name}: ${statSync(out).size} bytes`);
}

server.close();
console.log('done');
