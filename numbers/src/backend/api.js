// The only door between the UI and "the server". fake.js now; Devvit server endpoints after the port.
// getDaily(date) -> { dayIndex, iso, paletteIndex, tiers:[{tier, seed, board|null}] }
// submitRun(dayIndex, tier, { lines:[[cell...]...] }) -> { lines, best, isNewBest, tries, rank, total }
// getLeaderboard(dayIndex, tier, n) / getStreak() / getBests(dayIndex) / postResultComment(text) / getFlair()
import { FakeBackend } from './fake.js';
export const api = new FakeBackend();
