// Primeline storage and run checking, written against the Devvit Redis client's method shapes.
// Kept apart from index.js so tests can run it with an in-memory stand-in (tests/server.test.mjs).
import { dailyInfo, TIERS } from '../../../numbers/src/core/daily.js';
import { DAILY_TABLE } from '../../../numbers/src/core/daily-table.js';
import { generateBoard, NUM_TIERS } from '../../../numbers/src/core/generator.js';
import { canAppend, canCommit, chain } from '../../../numbers/src/core/evaluate.js';
import { neighbours } from '../../../numbers/src/core/solver.js';

// Flair comes from how many puzzles you have solved in one line.
export const FLAIRS = [[0, 'Counter'], [3, 'Reckoner'], [8, 'Calculator'], [15, 'Prime Mover'], [30, 'One-Liner']];
const K = {
  board: (day, tier) => `board:${day}:${tier}`,
  lb: (day, tier) => `lb:${day}:${tier}`,
  run: (day, tier, u) => `run:${day}:${tier}:${u}`,
  streak: (u) => `streak:${u}`,
  perfects: (u) => `perfects:${u}`,
  practiced: (u) => `practiced:${u}`,
  post: (day) => `post:${day}`,
};
const dateOf = (day) => new Date(Date.UTC(2026, 0, 1) + day * 86400000);

// The board for one day and tier, with its answer. From the prebuilt table when the day is in it;
// otherwise generated once from the day's seed (the same board the game's own generator would make) and kept in Redis.
export async function getBoard(redis, day, tier) {
  const d = dailyInfo(dateOf(day));
  const row = DAILY_TABLE[d.iso]?.[tier];
  if (row) return { ...row, tiles: [...row.tiles] };
  const cached = await redis.get(K.board(day, tier));
  if (cached) return JSON.parse(cached);
  const seed = d.tiers.find((t) => t.tier === tier).seed;
  const b = generateBoard(seed, NUM_TIERS[tier]);
  const keep = { cols: b.cols, rows: b.rows, tiles: b.tiles, target: b.target, solution: b.solution, solutions: b.solutions, searchSpace: b.searchSpace };
  await redis.set(K.board(day, tier), JSON.stringify(keep));
  return keep;
}

// What the player's browser gets: the board without its answer.
export const publicBoard = (b) => b && { cols: b.cols, rows: b.rows, tiles: b.tiles, target: b.target };

export async function getDaily(redis, now = new Date()) {
  const d = dailyInfo(now);
  d.tiers = await Promise.all(d.tiers.map(async (t) => ({ tier: t.tier, board: publicBoard(await getBoard(redis, d.dayIndex, t.tier)) })));
  return d;
}

// Re-plays the submitted lines on the board. Returns the line count if the lines are legal and spell the target,
// otherwise throws with the reason. The player's own count is never trusted. Lines after the first may start on a
// sign; chain() (shared with the game) works out what they build.
export function checkRun(board, lines) {
  const n = board.cols * board.rows;
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > n) throw new Error('bad run');
  const nb = neighbours(board.cols, board.rows);
  const used = new Set(); const all = [];
  for (const [i, line] of lines.entries()) {
    if (!Array.isArray(line) || !line.length) throw new Error('bad run');
    const toks = [];
    for (let k = 0; k < line.length; k++) {
      const c = line[k];
      if (!Number.isInteger(c) || c < 0 || c >= n) throw new Error('bad run');
      if (used.has(c)) throw new Error('a tile was used twice');
      if (k && !nb[line[k - 1]].includes(c)) throw new Error('a line jumped between tiles that do not touch');
      if (!canAppend(toks, board.tiles[c], i > 0)) throw new Error('a line broke the drag rules');
      used.add(c); toks.push(board.tiles[c]);
    }
    if (!canCommit(toks)) throw new Error('a line could not be committed');
    all.push(toks);
  }
  const { built, error } = chain(all);
  if (error) throw new Error('a line that starts on a sign could not be applied');
  if (built !== String(board.target)) throw new Error('those lines do not make the target');
  return lines.length;
}

export async function submitRun(redis, user, day, tier, run, now = new Date()) {
  const today = dailyInfo(now).dayIndex;
  if (!TIERS.includes(tier)) throw new Error('bad tier');
  if (day !== today && day !== today - 1) throw new Error('that puzzle has closed');
  const lines = checkRun(await getBoard(redis, day, tier), run?.lines);
  const rk = K.run(day, tier, user);
  const prev = (await redis.hGetAll(rk)) || {};
  const tries = (+prev.tries || 0) + 1;
  const best = prev.best != null ? +prev.best : null;
  const isNewBest = best === null || lines < best;
  await redis.hSet(rk, { tries: String(tries), ...(isNewBest ? { best: String(lines), lines: JSON.stringify(run.lines) } : {}) });
  if (isNewBest) {
    await redis.zAdd(K.lb(day, tier), { member: user, score: lines });
    if (lines === 1) await redis.set(K.perfects(user), String(+((await redis.get(K.perfects(user))) || 0) + 1));
  }
  await bumpStreak(redis, user, day);
  const lb = await getLeaderboard(redis, user, day, tier, 5);
  return { lines, best: isNewBest ? lines : best, isNewBest, tries, rank: lb.me?.rank ?? null, total: lb.total };
}

async function bumpStreak(redis, user, day) {
  const s = (await redis.hGetAll(K.streak(user))) || {};
  const last = s.lastDay != null ? +s.lastDay : null; let cur = +s.current || 0; let longest = +s.longest || 0;
  if (last === day) return;
  cur = last === day - 1 ? cur + 1 : 1; longest = Math.max(longest, cur);
  await redis.hSet(K.streak(user), { current: String(cur), longest: String(longest), lastDay: String(day) });
}

export async function getStreak(redis, user, now = new Date()) {
  const s = (await redis.hGetAll(K.streak(user))) || {}; const today = dailyInfo(now).dayIndex; const last = s.lastDay != null ? +s.lastDay : null;
  const alive = last === today || last === today - 1;
  return { current: alive ? +s.current || 0 : 0, longest: +s.longest || 0, playedToday: last === today };
}

// Fewest lines ranks first, so the board is read lowest score first.
export async function getLeaderboard(redis, user, day, tier, n = 5) {
  const key = K.lb(day, tier);
  const total = await redis.zCard(key);
  const top = (await redis.zRange(key, 0, n - 1, { by: 'rank' })).map((x) => ({ user: x.member, score: x.score, me: x.member === user }));
  let me = null;
  if (user) {
    const score = await redis.zScore(key, user);
    if (score != null) me = { user, score, rank: (await redis.zRank(key, user)) + 1 };
  }
  return { top, me, total };
}

export async function getBests(redis, user, day) {
  const out = {};
  for (const t of TIERS) { const b = await redis.hGet(K.run(day, t, user), 'best'); out[t] = b != null ? +b : null; }
  return out;
}

export async function flairTitle(redis, user, now = new Date()) {
  const p = +((await redis.get(K.perfects(user))) || 0);
  let title = FLAIRS[0][1]; for (const [th, t] of FLAIRS) if (p >= th) title = t;
  const st = await getStreak(redis, user, now);
  return st.current >= 3 ? `${title} · ${st.current}-day` : title;
}

export const hasPracticed = async (redis, user) => (await redis.get(K.practiced(user))) === '1';
export const setPracticed = async (redis, user) => { await redis.set(K.practiced(user), '1'); };
export const postKey = K.post;
