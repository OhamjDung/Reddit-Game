// Computes par off the main thread when the precomputed daily table doesn't have it,
// and for random puzzles (which pass their own seed instead of a day).
import { makeLevel } from './level.js';
import { seedFor } from './daily.js';
import { runBot } from './bot.js';
self.onmessage = (e) => {
  const { id, dayIndex, tier, kind, scene, sub, seed } = e.data;
  const L = makeLevel({ seed: seed ?? seedFor(dayIndex, tier, sub), kind, scene, tier });
  const r = runBot(L);
  self.postMessage({ id, dayIndex, tier, par: r.par });
};
