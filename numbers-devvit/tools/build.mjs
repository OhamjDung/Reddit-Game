// Devvit build. Produces:
//   dist/client/game.html + src/...   the HTML game (expanded view), dev panel removed, backend swapped for devvit-api.js,
//                                     and the daily table removed (it holds every answer; the server sends boards without them)
//   dist/client/splash.html/.js      the feed view (bundled, since it imports @devvit/web/client)
//   dist/server/index.cjs            the server, one self-contained CommonJS file (Devvit's requirement)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const client = path.join(here, 'dist/client'), server = path.join(here, 'dist/server');
fs.rmSync(path.join(here, 'dist'), { recursive: true, force: true });
execFileSync(process.execPath, [path.join(here, '../numbers/tools/build.mjs'), client], { stdio: 'inherit' });
fs.renameSync(path.join(client, 'index.html'), path.join(client, 'game.html'));
fs.rmSync(path.join(client, 'complete.html')); // Primeline Complete is not on the Reddit app yet
fs.copyFileSync(path.join(here, 'src/client/devvit-api.js'), path.join(client, 'src/backend/api.js'));
fs.rmSync(path.join(client, 'src/backend/fake.js'));
fs.rmSync(path.join(client, 'src/core/daily-table.js'));
fs.copyFileSync(path.join(here, 'src/client/splash.html'), path.join(client, 'splash.html'));
await build({ entryPoints: [path.join(here, 'src/client/splash.js')], outfile: path.join(client, 'splash.js'), bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, logLevel: 'warning' });
await build({ entryPoints: [path.join(here, 'src/server/index.js')], outfile: path.join(server, 'index.cjs'), bundle: true, format: 'cjs', platform: 'node', target: 'node22', logLevel: 'warning' });
const size = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
console.log('client splash', size(path.join(client, 'splash.js')), '| server', size(path.join(server, 'index.cjs')));
