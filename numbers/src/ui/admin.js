// Development-only dev panel (?admin=1). tools/build.mjs leaves it out of the submission build.
// Difficulty presets run past Hard; every generator knob is editable; solver readouts for the current board.
import { NUM_DEFAULTS, NUM_TIERS } from '../core/generator.js';
import { formula } from '../core/evaluate.js';
import { hashStr } from '../core/rng.js';
import { PALETTES, applyPalette } from './palette.js';
import { view, playBoard, genBoard, toast } from './app.js';

// Past Hard. Each step adds grid, solution length and target digits, and allows fewer one-line solutions.
export const EXTRA_TIERS = {
  brutal: { cols: 7, rows: 7, solLen: 11, targetDigits: 5, wDiv: 1.4, maxSolutions: 2, primeTarget: 5, joinProb: 0.25 },
  insane: { cols: 7, rows: 8, solLen: 13, targetDigits: 6, wDiv: 1.6, maxSolutions: 1, primeTarget: 6, joinProb: 0.3, tries: 12, repairRounds: 30 },
  absurd: { cols: 8, rows: 8, solLen: 15, targetDigits: 7, wDiv: 1.8, maxSolutions: 1, primeTarget: 8, joinProb: 0.3, tries: 6, repairRounds: 20 },
};
const PRESETS = { ...NUM_TIERS, ...EXTRA_TIERS };
const GROUPS = {
  'Grid & solution': ['cols', 'rows', 'solLen', 'targetDigits', 'joinProb'],
  'Operators': ['opFrac', 'wPlus', 'wMinus', 'wTimes', 'wDiv'],
  'Primes': ['primeTile', 'primeTarget', 'primePieces'],
  'Uniqueness & search': ['maxSolutions', 'needNegative', 'needFloor', 'tries', 'repairRounds', 'repairBatch'],
};
const css = `
#adm{position:fixed;right:8px;top:56px;z-index:20;width:268px;max-height:calc(100dvh - 72px);overflow:auto;background:rgba(255,255,255,.95);border:1px solid rgba(0,0,0,.15);border-radius:10px;font:12px/1.3 system-ui;color:#222;box-shadow:0 8px 30px rgba(0,0,0,.12)}
#adm.min{width:auto} #adm.min>*:not(.top){display:none}
#adm .top{display:flex;justify-content:space-between;padding:6px 8px;font-weight:600;border-bottom:1px solid #eee;cursor:pointer;position:sticky;top:0;background:#fff}
#adm details{border-bottom:1px solid #eee}#adm summary{padding:6px 8px;cursor:pointer;font-weight:600}
#adm .row{display:grid;grid-template-columns:1fr 84px;gap:4px;padding:2px 8px;align-items:center}
#adm input,#adm select{width:100%;font:12px system-ui;padding:2px 4px}
#adm .btns{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px}#adm button{font:12px system-ui;padding:4px 8px}
#adm pre{margin:0;padding:6px 8px;white-space:pre-wrap;font:11px/1.35 ui-monospace,monospace;color:#444}
.tile.reveal{outline:3px dashed var(--accent);outline-offset:2px}`;
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };

export function mountAdmin(S) {
  const st = el('style'); st.textContent = css; document.head.appendChild(st);
  const box = el('div'); box.id = 'adm'; document.body.appendChild(box);
  const cfg = { preset: 'hard', seed: 'dev-1', params: { ...NUM_DEFAULTS, ...NUM_TIERS.hard } };
  const top = el('div', 'top', 'Dev panel ▾'); top.onclick = () => box.classList.toggle('min'); box.appendChild(top);
  const sec = (title, open) => { const d = el('details'); if (open) d.open = true; d.appendChild(el('summary', '', title)); box.appendChild(d); return d; };
  const row = (p, label, input) => { const r = el('div', 'row'); r.appendChild(el('label', '', label)); r.appendChild(input); p.appendChild(r); return input; };


  const btn = (p, t, f) => { const b = el('button', '', t); b.onclick = f; p.appendChild(b); return b; };
  // Day: step through days. Reloads the page on that day with the dev panel still open.
  const dsec = sec('Day', true); const drow = el('div', 'btns'); dsec.appendChild(drow);
  const goDay = (di, more = {}) => { const u = new URL(location.href); u.searchParams.set('admin', '1'); u.searchParams.set('day', di); for (const [k, v] of Object.entries(more)) v == null ? u.searchParams.delete(k) : u.searchParams.set(k, v); location.href = u.href; };
  const curDay = S.daily.dayIndex;
  const todayDay = Math.round((Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - Date.UTC(2026, 0, 1)) / 86400000);
  btn(drow, '◀', () => goDay(curDay - 1));
  drow.appendChild(el('span', '', new Date(Date.UTC(2026, 0, 1) + curDay * 86400000).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) + (curDay === todayDay ? ' (today)' : '')));
  btn(drow, '▶', () => goDay(curDay + 1));
  btn(drow, 'Today', () => goDay(todayDay));

  const g = sec('Board', true);
  const ps = el('select'); for (const k of Object.keys(PRESETS)) { const o = el('option', '', k); o.value = k; ps.appendChild(o); }
  ps.value = cfg.preset; ps.onchange = () => { cfg.preset = ps.value; cfg.params = { ...NUM_DEFAULTS, ...PRESETS[ps.value] }; drawParams(); };
  row(g, 'difficulty', ps);
  const si = el('input'); si.value = cfg.seed; si.onchange = () => (cfg.seed = si.value); row(g, 'seed', si);
  const pal = el('select'); PALETTES.forEach((p, i) => { const o = el('option', '', p.name); o.value = i; pal.appendChild(o); }); pal.onchange = () => applyPalette(PALETTES[+pal.value]); row(g, 'palette', pal);
  const b1 = el('div', 'btns'); g.appendChild(b1);
  const genB = btn(b1, 'Generate', () => gen());
  btn(b1, 'Next seed', () => { si.value = cfg.seed = String(cfg.seed).replace(/(\d+)$/, (m) => +m + 1) + (/\d$/.test(cfg.seed) ? '' : '-1'); gen(); });
  btn(b1, 'Reveal solution', () => reveal());
  btn(b1, 'Practice board', () => import('./app.js').then((m) => playBoard(m.PRACTICE, 'practice', { practice: true })));

  const out = el('pre', '', 'Readouts appear here.'); sec('Solver readouts', true).appendChild(out);
  const params = sec('Generator knobs', false);
  function drawParams() {
    params.querySelectorAll('details,.row').forEach((n) => n.remove());
    for (const [name, keys] of Object.entries(GROUPS)) {
      const d = el('details'); d.appendChild(el('summary', '', name)); params.appendChild(d);
      for (const k of keys) { const i = el('input'); i.type = 'number'; i.step = 'any'; i.value = cfg.params[k]; i.onchange = () => (cfg.params[k] = +i.value); row(d, k, i); }
    }
  }
  drawParams();

  const describe = (b, ms) => {
    if (!b) return 'No board met the bar, even relaxed. Loosen maxSolutions or shrink the grid.';
    const toks = b.solutionTokens || b.solution.map((c) => b.tiles[c]);
    const space = b.searchSpace == null ? 'too many to count (solver budget hit)' : b.searchSpace.toLocaleString();
    return [`target        ${b.target}`, `one-line sols ${b.solutions ?? '?'}`, `paths ≤ len ${toks.length}  ${space}`,
      `odds per guess ${b.searchSpace ? '1 in ' + Math.round(b.searchSpace / Math.max(1, b.solutions)).toLocaleString() : '—'}`,
      `grid          ${b.cols}×${b.rows}`, ms != null ? `gen time      ${(ms / 1000).toFixed(1)} s` : `gen time      precomputed`,
      b.attempt != null ? `attempt       ${b.attempt}` : '', `planted       ${formula(toks)} = ${b.target}`].filter(Boolean).join('\n');
  };
  let busy = false;
  S.onBoard = (b) => { if (!busy) out.textContent = describe(b, b.ms); }; // don't overwrite a running generate's progress
  if (S.board) S.onBoard(S.board);

  async function gen() {
    busy = true; genB.disabled = true; out.textContent = `Generating ${cfg.preset} (${cfg.params.cols}×${cfg.params.rows}, ${cfg.params.targetDigits}-digit target)…\nHard takes 5–50 s; past Hard can take minutes.`;
    const t0 = performance.now(); const tick = setInterval(() => { out.textContent = out.textContent.replace(/\n⏱.*$/, '') + `\n⏱ ${((performance.now() - t0) / 1000).toFixed(0)} s`; }, 1000);
    try { const b = await genBoard(hashStr(String(cfg.seed)), cfg.params); clearInterval(tick); if (!b || !b.tiles) { out.textContent = describe(null); return; } busy = false; playBoard(b, 'custom'); }
    catch (e) { clearInterval(tick); out.textContent = 'Generator error: ' + e.message; }
    finally { busy = false; genB.disabled = false; }
  }
  function reveal() {
    if (!S.board?.solution) return;
    S.board.solution.forEach((c, k) => setTimeout(() => { view.tileEls[c].classList.add('reveal'); }, k * 120));
    setTimeout(() => view.tileEls.forEach((t) => t.classList.remove('reveal')), 4000);
    toast(formula(S.board.solution.map((c) => S.board.tiles[c])) + ' = ' + S.board.target);
  }
}
