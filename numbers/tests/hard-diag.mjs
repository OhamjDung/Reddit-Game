import { generateBoard, NUM_TIERS } from '../src/core/generator.js';
import { seedFor } from '../src/core/daily.js';
const day = +(process.argv[2] || 343); const t0 = Date.now();
const b = generateBoard(seedFor(day, 'hard'), { ...NUM_TIERS.hard, onLog: (m) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', m) });
console.log('result', b.target, 'sols', b.solutions, 'attempt', b.attempt, ((Date.now() - t0) / 1000).toFixed(1) + 's');
