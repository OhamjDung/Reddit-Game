// Runs the server's storage and scoring (src/server/store.js) against an in-memory Redis stand-in
// with the same method shapes as Devvit's redis client. Plays a real run on today's level first.
import * as S from '../src/server/store.js';
import { makeLevel, makeDailyLevel } from '../../organic/src/core/level.js';
import { Run } from '../../organic/src/core/rules.js';
import { seedFor } from '../../organic/src/core/daily.js';
import { makeRng } from '../../organic/src/core/rng.js';
import { MemRedis } from './mem-redis.js';

let pass = 0, failN = 0; const ok = (c, m) => { c ? pass++ : failN++; console.log(c ? 'ok  ' : 'FAIL', m); };

const now = new Date(); const d = S.getDaily(now); const day = d.dayIndex; const tier = 'easy';
const t = d.tiers.find((x) => x.tier === tier);
const L = t.sub != null ? makeLevel({ seed: seedFor(day, tier, t.sub), kind: d.generator, scene: d.scene, tier }) : makeDailyLevel({ dayIndex: day, tier, kind: d.generator, scene: d.scene });
const run = new Run(L); const rng = makeRng('server-test'); let next = 40;
while (!run.failed && L.world.step < 2400) { if (L.world.step === next) { const live = L.world.branches.filter((b) => !b.removed); if (live.length) run.cut(rng.pick(live).id); next += 50 + Math.floor(rng() * 40); } run.tick(); }
for (let i = 0; i < 360 && !run.failed; i++) run.tick();
console.log(`client run: ${run.cuts.length} cuts, banked ${(run.safe * 100).toFixed(1)}%, failed: ${run.failed || 'no'}`);

const R = new MemRedis(); await R.zAdd(`lb:${day}:${tier}`, { member: 'rival_a', score: 0.9 }, { member: 'rival_b', score: 0.01 });
const t0 = Date.now(); const res = await S.submitRun(R, 'alice', day, tier, { cuts: run.cuts, score: run.safe }, now); const ms = Date.now() - t0;
ok(Math.abs(res.score - Math.round(run.safe * 1e4) / 1e4) < 1e-9 && res.clientScoreMatched, `server replay score ${res.score} matches client (${ms} ms on this PC)`);
ok(res.isNewBest && res.attempts === 1, 'first run is a new best');
const expRank = 1 + (0.9 > res.score) + (0.01 > res.score); ok(res.rank === expRank && res.total === 3, `rank ${res.rank} of ${res.total}`);
const lie = await S.submitRun(R, 'alice', day, tier, { cuts: [], score: 0.99 }, now);
ok(lie.score === 0 && !lie.clientScoreMatched && lie.best === res.score, 'a claimed 99% with no cuts scores 0 and does not replace the best');
ok((await S.getBests(R, 'alice', day)).easy === res.score, 'bests per tier');
ok((await S.getStreak(R, 'alice', now)).current === 1, 'streak starts at 1');
await S.submitRun(R, 'bob', day - 1, tier, { cuts: [] }, now); await S.submitRun(R, 'bob', day, tier, { cuts: [] }, now);
ok((await S.getStreak(R, 'bob', now)).current === 2, 'yesterday + today = 2-day streak');
let threw = false; try { await S.submitRun(R, 'alice', day - 5, tier, { cuts: [] }, now); } catch { threw = true; } ok(threw, 'old puzzles are closed');
threw = false; try { await S.submitRun(R, 'alice', day, tier, { cuts: [['x', 1]] }, now); } catch { threw = true; } ok(threw, 'malformed cut list rejected');
const lb = await S.getLeaderboard(R, 'alice', day, tier, 5); ok(lb.top[0].user === 'rival_a' && lb.me.user === 'alice', 'leaderboard top and me');
ok(typeof (await S.flairTitle(R, 'alice', now)) === 'string', `flair "${await S.flairTitle(R, 'alice', now)}"`);
ok(!(await S.hasPracticed(R, 'alice')) && (await S.setPracticed(R, 'alice'), await S.hasPracticed(R, 'alice')), 'practice flag');
console.log(`${pass} passed, ${failN} failed`); process.exit(failN ? 1 : 0);
