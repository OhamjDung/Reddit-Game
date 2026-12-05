// Computes par off the main thread when the precomputed daily table doesn't have it.
import { makeLevel } from './level.js';
import { seedFor } from './daily.js';
import { runBot } from './bot.js';
self.onmessage = (e) => {
  const { dayIndex, tier, kind, sub } = e.data;
  const L = makeLevel({ seed: seedFor(dayIndex, tier, sub), kind, tier });
  const r = runBot(L);
  self.postMessage({ dayIndex, tier, par: r.par });
};
