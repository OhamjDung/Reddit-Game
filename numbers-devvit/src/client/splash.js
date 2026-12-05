// Inline (feed) view: date, today's Medium target, a corner of its board, your best, and Play (opens the expanded game).
import { requestExpandedMode } from '@devvit/web/client';
import { dateForDay } from '../../../numbers/src/core/daily.js';
import { isOp } from '../../../numbers/src/core/evaluate.js';
import { paletteFor } from '../../../numbers/src/ui/palette.js';
import { api } from './devvit-api.js';

const $ = (id) => document.getElementById(id);
$('play').addEventListener('click', (e) => requestExpandedMode(e, 'game'));
(async () => {
  const d = await api.getDaily();
  $('date').textContent = 'Daily · ' + dateForDay(d.dayIndex).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const p = paletteFor(d.dayIndex); const s = document.documentElement.style;
  s.setProperty('--bg', p.bg); s.setProperty('--tile', p.tile); s.setProperty('--tile-op', p.op); s.setProperty('--accent', p.accent);
  const m = d.tiers[1].board; $('target').textContent = m.target;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const t = m.tiles[y * m.cols + x]; const e = document.createElement('i'); e.textContent = t; if (isOp(t)) e.className = 'op'; $('mini').appendChild(e);
  }
  try { const b = await api.getBests(d.dayIndex); const best = Math.min(...Object.values(b).filter((x) => x != null)); if (isFinite(best)) $('best').textContent = `your best today ${best} line${best > 1 ? 's' : ''}`; } catch {}
})();
