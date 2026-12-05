// Game storage and scoring, written against the Devvit Redis client's method shapes.
// Kept apart from index.js so tests can run it with an in-memory stand-in (tests/server.test.mjs).
import { makeLevel, makeDailyLevel } from '../../../organic/src/core/level.js';
import { replay } from '../../../organic/src/core/rules.js';
import { dailyInfo, seedFor, TIERS } from '../../../organic/src/core/daily.js';
import { DAILY_TABLE } from '../../../organic/src/core/daily-table.js';

export const FLAIRS = [[0, 'Sapling'], [0.2, 'Pruner'], [0.4, 'Arborist'], [0.6, 'Stonekeeper'], [0.75, 'Heartwood']];
const K = {
  lb: (day, tier) => `lb:${day}:${tier}`,
  run: (day, tier, u) => `run:${day}:${tier}:${u}`,
  streak: (u) => `streak:${u}`,
  best: (u) => `bestEver:${u}`,
  practiced: (u) => `practiced:${u}`,
  post: (day) => `post:${day}`,
};

export function getDaily(now = new Date()) {
  const d = dailyInfo(now); const row = DAILY_TABLE[d.iso] || {};
  d.tiers = d.tiers.map((t) => ({ ...t, sub: row[t.tier]?.sub ?? null, par: row[t.tier]?.par ?? null }));
  return d;
}

// The score that counts is the server's own re-run of the cut list, never the client's number.
export function scoreRun(day, tier, cuts, d = getDaily()) {
  const t = d.tiers.find((x) => x.tier === tier); const kind = d.generator, scene = d.scene;
  const make = () => (t.sub != null ? makeLevel({ seed: seedFor(day, tier, t.sub), kind, scene, tier }) : makeDailyLevel({ dayIndex: day, tier, kind, scene }));
  return replay(make, cuts);
}

export function validRun(run) {
  return run && Array.isArray(run.cuts) && run.cuts.length <= 400 &&
    run.cuts.every((c) => Array.isArray(c) && c.length === 2 && Number.isInteger(c[0]) && Number.isInteger(c[1]) && c[0] >= 0 && c[0] < 1e6 && c[1] >= 0 && c[1] < 5000);
}

export async function submitRun(redis, user, day, tier, run, now = new Date()) {
  const d = getDaily(now);
  if (!TIERS.includes(tier)) throw new Error('bad tier');
  if (day !== d.dayIndex && day !== d.dayIndex - 1) throw new Error('that puzzle has closed');
  if (!validRun(run)) throw new Error('bad run');
  const r = scoreRun(day, tier, run.cuts, day === d.dayIndex ? d : getDaily(new Date(now.getTime() - 86400000)));
  const score = Math.round(r.score * 1e4) / 1e4;
  const rk = K.run(day, tier, user);
  const prev = await redis.hGetAll(rk) || {};
  const attempts = (+prev.attempts || 0) + 1;
  const best = prev.best != null ? +prev.best : null;
  const isNewBest = best === null || score > best;
  await redis.hSet(rk, { attempts: String(attempts), ...(isNewBest ? { best: String(score), cuts: JSON.stringify(run.cuts) } : {}) });
  if (isNewBest) {
    await redis.zAdd(K.lb(day, tier), { member: user, score });
    const ever = +(await redis.get(K.best(user)) || 0); if (score > ever) await redis.set(K.best(user), String(score));
  }
  await bumpStreak(redis, user, day);
  const lb = await getLeaderboard(redis, user, day, tier, 5);
  return { score, best: isNewBest ? score : best, isNewBest, attempts, rank: lb.me?.rank ?? null, total: lb.total, clientScoreMatched: Math.abs(score - (run.score ?? score)) < 1e-3 };
}

async function bumpStreak(redis, user, day) {
  const s = await redis.hGetAll(K.streak(user)) || {};
  const last = s.lastDay != null ? +s.lastDay : null; let cur = +s.current || 0; let longest = +s.longest || 0;
  if (last === day) return;
  cur = last === day - 1 ? cur + 1 : 1; longest = Math.max(longest, cur);
  await redis.hSet(K.streak(user), { current: String(cur), longest: String(longest), lastDay: String(day) });
}

export async function getStreak(redis, user, now = new Date()) {
  const s = await redis.hGetAll(K.streak(user)) || {}; const today = getDaily(now).dayIndex; const last = s.lastDay != null ? +s.lastDay : null;
  const alive = last === today || last === today - 1;
  return { current: alive ? +s.current || 0 : 0, longest: +s.longest || 0, playedToday: last === today };
}

export async function getLeaderboard(redis, user, day, tier, n = 5) {
  const key = K.lb(day, tier);
  const total = await redis.zCard(key);
  const top = (await redis.zRange(key, 0, n - 1, { by: 'rank', reverse: true })).map((x) => ({ user: x.member, score: x.score, me: x.member === user }));
  let me = null;
  if (user) {
    const score = await redis.zScore(key, user);
    if (score != null) { const asc = await redis.zRank(key, user); me = { user, score, rank: total - asc }; }
  }
  return { top, me, total };
}

export async function getBests(redis, user, day) {
  const out = {};
  for (const t of TIERS) { const b = await redis.hGet(K.run(day, t, user), 'best'); out[t] = b != null ? +b : null; }
  return out;
}

export async function flairTitle(redis, user, now = new Date()) {
  const best = +(await redis.get(K.best(user)) || 0);
  let title = FLAIRS[0][1]; for (const [th, t] of FLAIRS) if (best >= th) title = t;
  const st = await getStreak(redis, user, now);
  return st.current >= 3 ? `${title} · ${st.current}-day` : title;
}

export const hasPracticed = async (redis, user) => (await redis.get(K.practiced(user))) === '1';
export const setPracticed = async (redis, user) => { await redis.set(K.practiced(user), '1'); };
export const postKey = K.post;
