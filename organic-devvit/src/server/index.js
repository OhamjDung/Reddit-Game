// Stonecradle Devvit Web server: the routes in routes.js, behind Devvit's createServer.
// Bundled by tools/build.mjs into dist/server/index.cjs.
import { serve } from '@hono/node-server';
import { context, redis, reddit, createServer, getServerPort } from '@devvit/web/server';
import { makeApp } from './routes.js';

const app = makeApp({ context, redis, reddit });
serve({ fetch: app.fetch, createServer, port: getServerPort() });
