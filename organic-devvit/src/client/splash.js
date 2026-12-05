// Inline (feed) view: date, a drawing of today's Easy structure, your best, and Play (opens the expanded game).
import { requestExpandedMode } from '@devvit/web/client';
import { makeLevel } from '../../../organic/src/core/level.js';
import { seedFor, dateForDay } from '../../../organic/src/core/daily.js';
import { paletteFor } from '../../../organic/src/render/palette.js';
import { fitView, drawTerrain, drawStructure, drawBoulder, makeBoulderShape } from '../../../organic/src/render/draw.js';
import { FLOOR } from '../../../organic/src/core/physics.js';
import { api } from './devvit-api.js';

document.getElementById('play').addEventListener('click', (e) => requestExpandedMode(e, 'game'));
(async () => {
  const d = await api.getDaily();
  document.getElementById('date').textContent = 'Daily · ' + dateForDay(d.dayIndex).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const pal = paletteFor(d.paletteIndex); document.body.style.background = pal.bg;
  try { const b = await api.getBests(d.dayIndex); const best = Math.max(...Object.values(b).filter((x) => x != null)); if (isFinite(best)) document.getElementById('best').textContent = `your best today ${Math.round(best * 100)}%`; } catch {}
  // drawing is best-effort: the Play button works without it
  setTimeout(() => {
    try {
      const t = d.tiers[0]; const L = makeLevel({ seed: seedFor(d.dayIndex, 'easy', t.sub ?? 0), kind: d.generator, scene: d.scene, tier: 'easy' });
      const cv = document.getElementById('thumb'); const ctx = cv.getContext('2d'); ctx.setTransform(2, 0, 0, 2, 0, 0);
      const v = fitView(L.bounds, 220, 150, { padTop: 6, padBottom: 0, padX: 8, groundBand: (L.viewBand ?? 0.08) * 0.75 });
      drawTerrain(ctx, v, pal, L.terrain || FLOOR); drawStructure(ctx, v, pal, L.world, L.kind, {}); drawBoulder(ctx, v, pal, L.world.boulder, makeBoulderShape(L.seed));
    } catch (e) { console.warn('thumb', e); }
  }, 30);
})();
