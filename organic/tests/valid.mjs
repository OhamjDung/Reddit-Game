import { makeLevel } from '../src/core/level.js';
for (const kind of ['tree', 'mold']) { let ok = 0, n = 0; const bad = [];
  for (let s = 1; s <= 16; s++) { const L = makeLevel({ seed: s, kind, tier: 'medium' }); n++; if (L.valid) ok++; else bad.push(`${s}:${L.creep.toFixed(3)}`); }
  console.log(kind, `${ok}/${n} valid`, bad.join(' ')); }
