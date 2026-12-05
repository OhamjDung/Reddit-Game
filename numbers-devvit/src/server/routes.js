// All HTTP routes. Takes its clients as arguments so the same routes run on Devvit (index.js)
// and locally against an in-memory Redis (tools/local.mjs).
import { Hono } from 'hono';
import * as S from './store.js';
import { TIERS } from '../../../numbers/src/core/daily.js';

export function makeApp({ context, redis, reddit }) {
  const app = new Hono();
  const api = new Hono();
  const internal = new Hono();

  const who = async () => context.username || (await reddit.getCurrentUsername()) || null;
  const fail = (c, e, code = 400) => c.json({ error: String(e?.message || e) }, code);

  api.get('/daily', async (c) => c.json(await S.getDaily(redis)));
  api.get('/user', async (c) => c.json({ name: await who() }));
  api.get('/bests/:day', async (c) => { const u = await who(); return c.json(u ? await S.getBests(redis, u, +c.req.param('day')) : { easy: null, medium: null, hard: null }); });
  api.get('/streak', async (c) => { const u = await who(); return c.json(u ? await S.getStreak(redis, u) : { current: 0, longest: 0, playedToday: false }); });
  api.get('/leaderboard/:day/:tier', async (c) => c.json(await S.getLeaderboard(redis, await who(), +c.req.param('day'), c.req.param('tier'), +(c.req.query('n') || 5))));
  api.post('/run', async (c) => {
    const u = await who(); if (!u) return fail(c, 'log in to save a score', 401);
    try { const { day, tier, run } = await c.req.json(); return c.json(await S.submitRun(redis, u, day, tier, run)); } catch (e) { return fail(c, e); }
  });
  api.get('/flair', async (c) => {
    const u = await who(); if (!u) return c.json({ title: S.FLAIRS[0][1] });
    const title = await S.flairTitle(redis, u);
    try { await reddit.setUserFlair({ subredditName: context.subredditName, username: u, text: title }); } catch {}
    return c.json({ title });
  });
  api.post('/comment', async (c) => {
    const { text } = await c.req.json();
    if (!context.postId || typeof text !== 'string' || text.length > 600) return fail(c, 'bad comment');
    try { await reddit.submitComment({ id: context.postId, text, runAs: 'USER' }); return c.json({ ok: true }); } catch (e) { return fail(c, e, 500); }
  });
  api.get('/practiced', async (c) => { const u = await who(); return c.json({ practiced: u ? await S.hasPracticed(redis, u) : false }); });
  api.post('/practiced', async (c) => { const u = await who(); if (u) await S.setPracticed(redis, u); return c.json({ ok: true }); });

  // One post per day; the menu item, the install trigger and the midnight-UTC cron all go through here.
  async function createDailyPost() {
    const d = await S.getDaily(redis);
    const existing = await redis.get(S.postKey(d.dayIndex));
    if (existing) return existing;
    const date = new Date(Date.UTC(2026, 0, 1) + d.dayIndex * 86400000).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    const post = await reddit.submitCustomPost({ subredditName: context.subredditName, title: `Primeline · ${date} · make ${d.tiers[1].board.target}`, entry: 'default' });
    await redis.set(S.postKey(d.dayIndex), post.id);
    return post.id;
  }
  // Builds tomorrow's boards now, so nobody waits on the generator when the day turns (only matters past the prebuilt table).
  async function warmTomorrow() { const d = await S.getDaily(redis); for (const t of TIERS) await S.getBoard(redis, d.dayIndex + 1, t); }

  internal.post('/menu/post-create', async (c) => {
    try { const id = await createDailyPost(); return c.json({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${id.replace(/^t3_/, '')}` }); }
    catch (e) { return c.json({ showToast: `Couldn't post: ${e.message}` }); }
  });
  internal.post('/triggers/on-app-install', async (c) => { try { await createDailyPost(); } catch {} return c.json({}); });
  internal.post('/cron/daily-post', async (c) => { try { await createDailyPost(); await warmTomorrow(); } catch {} return c.json({}); });

  app.route('/api', api);
  app.route('/internal', internal);
  return app;
}
