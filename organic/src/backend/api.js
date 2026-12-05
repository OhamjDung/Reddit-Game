// The only door between the UI and "the server". The HTML build uses fake.js (localStorage).
// The Devvit port swaps in an implementation that calls the app's server endpoints (Redis + replay).
//
// getDaily(date)                      -> { dayIndex, iso, generator, paletteIndex, tiers:[{tier, seed, scene, sub, par}] }
// submitRun(dayIndex, tier, run)      -> { score, best, isNewBest, rank, total }   run = { cuts:[[step, branch]], score }
// getLeaderboard(dayIndex, tier, n)   -> { top:[{user, score}], me:{user, score, rank} | null, total }
// getStreak()                         -> { current, longest, playedToday }
// getBests(dayIndex)                  -> { easy, medium, hard }  (best score per tier, or null)
// postResultComment(text, imageUrl?)  -> { ok }
// getFlair()                          -> { title }
// getUser()                           -> { name }
// practice: hasPracticed() / setPracticed()
import { FakeBackend } from './fake.js';
export const api = new FakeBackend();
