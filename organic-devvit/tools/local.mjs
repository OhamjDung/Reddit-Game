// Local stand-in for Devvit playtest: the real routes (src/server/routes.js) with an in-memory Redis and a
// stub Reddit client, plus the built client from dist/client. No Reddit account needed.
// usage: node tools/build.mjs && node tools/local.mjs [port]   then open /splash.html or /game.html
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { makeApp } from '../src/server/routes.js';
import { MemRedis } from '../tests/mem-redis.js';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url))); // serve dist/client from this package
const port = +(process.argv[2] || 8790);
const log = (...a) => console.log('[reddit stub]', ...a);
const context = { username: 'you', subredditName: 'stonecradle_dev', postId: 't3_local' };
const reddit = {
  getCurrentUsername: async () => 'you',
  setUserFlair: async (o) => log('setUserFlair', o.username, JSON.stringify(o.text)),
  submitComment: async (o) => log('submitComment on', o.id, 'as', o.runAs, '\n' + o.text),
  submitCustomPost: async (o) => { log('submitCustomPost', o.title); return { id: 't3_local' }; },
};
const app = makeApp({ context, redis: new MemRedis(), reddit });
app.use('/*', serveStatic({ root: './dist/client' }));
serve({ fetch: app.fetch, port }, () => console.log(`local Devvit stand-in on http://localhost:${port}/splash.html`));
