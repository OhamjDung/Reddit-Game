// Runs the server's storage and run checking (src/server/store.js) against an in-memory Redis stand-in
// with the same method shapes as Devvit's redis client. Uses today's real boards from the daily table.
import * as S from '../src/server/store.js';
import { dailyInfo, isoDay } from '../../numbers/src/core/daily.js';
import { DAILY_TABLE } from '../../numbers/src/core/daily-table.js';
import { generateBoard, NUM_TIERS } from '../../numbers/src/core/generator.js';
import { multiLineRoute } from '../../numbers/src/core/solver.js';
import { isOp } from '../../numbers/src/core/evaluate.js';
import { MemRedis } from './mem-redis.js';

let pass = 0, failN = 0; const ok = (c, m) => { c ? pass++ : failN++; console.log(c ? 'ok  ' : 'FAIL', m); };
const throws = async (f, m) => { let e = null; try { await f(); } catch (x) { e = x; } ok(!!e, `${m}${e ? ` ("${e.message}")` : ''}`); };

const now = new Date(); const day = dailyInfo(now).dayIndex; const tier = 'easy';
const R = new MemRedis();
const board = await S.getBoard(R, day, tier);
ok(DAILY_TABLE[isoDay(day)]?.[tier] && board.target === DAILY_TABLE[isoDay(day)][tier].target, `today's ${tier} comes from the daily table (make ${board.target})`);

const d = await S.getDaily(R, now);
ok(d.tiers.length === 3 && d.tiers.every((t) => t.board && t.board.target && !('solution' in t.board) && !('solutions' in t.board)), 'boards sent to players carry no answer');

// one tile per digit of the target: legal before the 3-tile minimum, refused now
const used = new Set(); const oneTile = [...String(board.target)].map((ch) => { const c = board.tiles.findIndex((t, i) => t === ch && !used.has(i)); used.add(c); return [c]; });
await throws(() => S.submitRun(R, 'alice', day, tier, { lines: oneTile }, now), 'one-tile lines are refused (3-tile minimum)');
await throws(() => S.submitRun(R, 'alice', day, tier, { lines: [board.solution.slice(0, 2)] }, now), 'a 2-tile line is refused');
const fallback = multiLineRoute(board, board.target).lines;
await R.zAdd(`lb:${day}:${tier}`, { member: 'rival_a', score: 1 }, { member: 'rival_b', score: 4 });
const r1 = await S.submitRun(R, 'alice', day, tier, { lines: fallback }, now);
ok(r1.lines === fallback.length && r1.isNewBest && r1.tries === 1, `a ${r1.lines}-line route (each line 3+ tiles): new best`);
const r2 = await S.submitRun(R, 'alice', day, tier, { lines: [board.solution] }, now);
ok(r2.lines === 1 && r2.isNewBest && r2.best === 1 && r2.tries === 2, 'the planted one-line answer scores 1 line');
ok(r2.rank === 1 && r2.total === 3, `fewest lines ranks first; a tie (alice and rival_a, 1 line) is ordered by name: rank ${r2.rank} of ${r2.total}`);
const r3 = await S.submitRun(R, 'alice', day, tier, { lines: fallback }, now);
ok(!r3.isNewBest && r3.best === 1 && r3.tries === 3, 'a worse run later does not replace the best');
ok((await R.get('perfects:alice')) === '1', 'one-line solves counted once per puzzle');

// cheating and malformed runs
const op = board.tiles.findIndex(isOp);
const far = (() => { for (let a = 0; a < board.tiles.length; a++) for (let b = 0; b < board.tiles.length; b++) { const dx = Math.abs(a % board.cols - b % board.cols), dy = Math.abs(((a / board.cols) | 0) - ((b / board.cols) | 0)); if (Math.max(dx, dy) > 1 && !isOp(board.tiles[a]) && !isOp(board.tiles[b])) return [a, b]; } })();
await throws(() => S.submitRun(R, 'mallory', day, tier, { lines: [[board.tiles.findIndex((t) => !isOp(t))]] }, now), 'a legal line that does not make the target is refused');
await throws(() => S.submitRun(R, 'mallory', day, tier, { lines: [board.solution, board.solution] }, now), 'reusing tiles is refused');
await throws(() => S.submitRun(R, 'mallory', day, tier, { lines: [far] }, now), 'a line jumping between tiles that do not touch is refused');
await throws(() => S.submitRun(R, 'mallory', day, tier, { lines: [[op]] }, now), 'a line made of a sign alone is refused');
await throws(() => S.submitRun(R, 'mallory', day, tier, { lines: [board.solution.slice(0, board.solution.findLastIndex((c) => isOp(board.tiles[c])) + 1)] }, now), 'a line ending on a sign is refused');
await throws(() => S.submitRun(R, 'mallory', day, tier, { lines: [['x']] }, now), 'malformed tile numbers are refused');
await throws(() => S.submitRun(R, 'mallory', day, tier, { lines: [] }, now), 'an empty run is refused');
await throws(() => S.submitRun(R, 'alice', day - 5, tier, { lines: [board.solution] }, now), 'old puzzles are closed');
ok((await R.zScore(`lb:${day}:${tier}`, 'mallory')) === undefined, 'refused runs never reach the leaderboard');

// lines that start on a sign, on a small hand-made board:
//   1 2 ×
//   4 + 3
//   5 6 7
// "1 + 2" makes 3; "× 3 7" then multiplies it by 37 to make 111. "1 + 2" then "4 5 6" writes 3456.
const tiny = (target) => ({ cols: 3, rows: 3, tiles: ['1', '2', '×', '4', '+', '3', '5', '6', '7'], target });
ok(S.checkRun(tiny(111), [[0, 4, 1], [2, 5, 8]]) === 2, 'a line that starts on a sign works on the number the line before it made (3 × 37 = 111)');
ok(S.checkRun(tiny(3456), [[0, 4, 1], [3, 6, 7]]) === 2, 'plain lines still write their numbers in a row (3, then 456)');
await throws(() => S.checkRun(tiny(3111), [[0, 4, 1], [2, 5, 8]]), 'a sign line does not write new digits (3 then × 37 is 111, not 3111)');
await throws(() => S.checkRun(tiny(111), [[2, 5, 8], [0, 4, 1]]), 'the first line cannot start on a sign');
await throws(() => S.checkRun(tiny(111), [[0, 4, 1], [2, 5]]), 'a 2-tile sign line is refused (3-tile minimum)');

// streaks, bests, flair, practice
const yb = await S.getBoard(R, day - 1, tier);
await S.submitRun(R, 'bob', day - 1, tier, { lines: [yb.solution] }, now); await S.submitRun(R, 'bob', day, tier, { lines: [board.solution] }, now);
ok((await S.getStreak(R, 'bob', now)).current === 2, 'yesterday + today = 2-day streak');
const b = await S.getBests(R, 'alice', day); ok(b.easy === 1 && b.medium === null, 'bests per tier');
ok((await S.flairTitle(R, 'alice', now)) === 'Counter', `flair "${await S.flairTitle(R, 'alice', now)}"`);
ok(!(await S.hasPracticed(R, 'alice')) && (await S.setPracticed(R, 'alice'), await S.hasPracticed(R, 'alice')), 'practice flag');

// a day past the prebuilt table: generated once from the day's seed, kept in Redis, same board the game would build
const late = Object.keys(DAILY_TABLE).sort().pop(); const lateDay = Math.round((Date.parse(late) - Date.UTC(2026, 0, 1)) / 86400000) + 3;
ok(!DAILY_TABLE[isoDay(lateDay)], `${isoDay(lateDay)} is past the table`);
for (const t of ['easy', 'medium']) {
  const t0 = Date.now(); const g = await S.getBoard(R, lateDay, t); const ms = Date.now() - t0;
  const again = await S.getBoard(R, lateDay, t);
  const local = generateBoard(dailyInfo(new Date(Date.UTC(2026, 0, 1) + lateDay * 86400000)).tiers.find((x) => x.tier === t).seed, NUM_TIERS[t]);
  ok(JSON.stringify(again.tiles) === JSON.stringify(local.tiles) && again.target === local.target && S.checkRun(g, [g.solution]) === 1,
    `${t}: generated in ${ms} ms, saved, and identical to the game's own generator (make ${g.target}, ${g.solutions} one-line answers)`);
}
console.log(`${pass} passed, ${failN} failed`); process.exit(failN ? 1 : 0);
