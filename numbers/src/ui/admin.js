// Development-only dev panel (?admin=1). tools/build.mjs leaves it out of the submission build.
// Every generator setting has a plain name, a slider with a number box, and an ⓘ button that explains it.
import { NUM_DEFAULTS, NUM_TIERS, COMPLETE, answerLength, opCounts } from '../core/generator.js';
import { formula, MIN_LINE } from '../core/evaluate.js';
import { hashStr } from '../core/rng.js';
import { PALETTES, applyPalette } from './palette.js';
import { view, playBoard, genBoard, toast } from './app.js';

// Past Hard: a bigger 6×7 board, a longer target and exactly one answer. (Bigger boards with answers a third of the board
// long hold too many lines to check: a 7×7 board would take hours.)
export const EXTRA_TIERS = { brutal: { cols: 6, rows: 7, targetDigits: 7, maxSolutions: 1, primeTarget: 5 } };
const PRESETS = { ...NUM_TIERS, ...EXTRA_TIERS, complete: { ...COMPLETE, complete: true } };

// [label, help, min, max, step]
const KNOBS = {
  cols: ['Columns', 'Board width in tiles.', 3, 8, 1],
  rows: ['Rows', 'Board height in tiles.', 3, 8, 1],
  lenFrac: ['Answer length', 'How much of the board the one-line answer covers. 0.33 means a third of the tiles. See “No easy pattern” for which shorter lines may also make the target.', 0.15, 0.6, 0.01],
  targetDigits: ['Target digits', 'How many digits the target has. More digits make it rarer for a short line to hit the target by accident, which is what lets a long answer be the only one. Each extra digit makes the search for a board slower.', 2, 8, 1],
  maxSolutions: ['Answers allowed', 'The most one-line answers a board may have, of any length. A line short enough to count as an easy pattern is never one of them: it may not make the target at all.', 1, 10, 1],
  easyFrac: ['No easy pattern', 'No line up to this share of the answer’s length may make the target. 0.5 with a 10-tile answer means no line of 5 tiles or fewer. Longer lines may make it, and count as answers.', 0.2, 1, 0.05],
  maxJoinAns: ['Joined digits', 'The answer joins at most this many digits into one number. 2 means numbers up to 99, so it can be worked out in your head.', 1, 4, 1],
  runDigits: ['Running total', 'The answer’s running total never has more digits than this. 0 means as many digits as the target.', 0, 8, 1],
  maxStraight: ['Straight run', 'Longest straight stretch the answer may have, in tiles. 3 means it must turn at least every third tile.', 2, 8, 1],
  minTurnFrac: ['Turniness', 'Share of the answer’s steps that must change direction. Higher makes a more winding answer.', 0, 0.9, 0.05],
  minSpan: ['Spread', 'The answer must reach across at least this share of the columns and of the rows. Stops it hugging one corner.', 0, 1, 0.05],
  opFrac: ['Operator share', 'Share of all tiles that are + − × ÷ instead of digits. More operators means shorter runs of joined digits and fewer possible lines.', 0.25, 0.5, 0.01],
  mixPlus: ['+ share', 'Share of the operators that are +. While filling the board the generator tops up whichever operator is furthest below its share.', 0, 1, 0.01],
  mixMinus: ['− share', 'Share of the operators that are −.', 0, 1, 0.01],
  mixTimes: ['× share', 'Share of the operators that are ×.', 0, 1, 0.01],
  mixDiv: ['÷ share', 'Share of the operators that are ÷ (division rounds down).', 0, 1, 0.01],
  maxOpGroup: ['Op clump', 'Biggest group of operators allowed to touch side by side. Bigger clumps read as walls a line cannot cross.', 1, 8, 1],
  max2x2Ops: ['Ops per 2×2', 'Most operators allowed in any 2×2 square of tiles.', 1, 4, 1],
  minDigitNb: ['Digit neighbours', 'Every operator must touch at least this many digits (diagonals count), so a line can come in and go out through it.', 0, 4, 1],
  primeTile: ['Prime digits', 'How much more often 2, 3, 5 and 7 appear than the other digits.', 1, 5, 0.1],
  primeTarget: ['Prime target', 'How strongly the generator prefers a prime target when it has a choice.', 0, 8, 0.5],
  primePieces: ['Prime pieces', 'Preference for targets whose 2-digit pieces are prime (for example 1 7 | 2 3).', 0, 4, 0.5],
  needNegative: ['Must dip below 0', '1 = the answer has to go below zero on the way to the target.', 0, 1, 1],
  needFloor: ['Must round down', '1 = the answer has to use a division that rounds down.', 0, 1, 1],
  tries: ['Board attempts', 'Boards to fill before giving up on this seed.', 1, 60, 1],
  candidates: ['Answer candidates', 'Lines compared on each board before the best one is picked as the answer.', 1, 60, 1],
};
const GROUPS = {
  'Board & answer': ['cols', 'rows', 'lenFrac', 'targetDigits', 'maxSolutions', 'easyFrac'],
  'Easy to work out': ['maxJoinAns', 'runDigits'],
  'Answer shape': ['maxStraight', 'minTurnFrac', 'minSpan'],
  'Operators': ['opFrac', 'mixPlus', 'mixMinus', 'mixTimes', 'mixDiv'],
  'No walls': ['maxOpGroup', 'max2x2Ops', 'minDigitNb'],
  'Primes': ['primeTile', 'primeTarget', 'primePieces'],
  'Search': ['needNegative', 'needFloor', 'tries', 'candidates'],
};
const css = `
#adm{position:fixed;right:8px;top:56px;z-index:20;width:300px;max-height:calc(100dvh - 72px);overflow:auto;background:rgba(255,255,255,.96);border:1px solid rgba(0,0,0,.15);border-radius:10px;font:12px/1.3 system-ui;color:#222;box-shadow:0 8px 30px rgba(0,0,0,.12)}
#adm.min{width:auto} #adm.min>*:not(.top){display:none}
#adm .top{display:flex;justify-content:space-between;padding:6px 8px;font-weight:600;border-bottom:1px solid #eee;cursor:pointer;position:sticky;top:0;background:#fff;z-index:1}
#adm details{border-bottom:1px solid #eee}#adm summary{padding:6px 8px;cursor:pointer;font-weight:600}
#adm .row{display:grid;grid-template-columns:1fr 84px;gap:4px;padding:2px 8px;align-items:center}
#adm .knob{padding:4px 8px 5px}
#adm .knob .hd{display:flex;align-items:center;gap:4px}
#adm .knob .hd b{font-weight:500}
#adm .knob .i{width:18px;height:18px;padding:0;border-radius:50%;border:1px solid #bbb;background:#fff;font:italic 600 11px/1 Georgia,serif;color:#555;cursor:pointer}
#adm .knob .i[aria-expanded=true]{background:#222;color:#fff;border-color:#222}
#adm .knob .ctl{display:grid;grid-template-columns:1fr 64px;gap:6px;align-items:center;margin-top:2px}
#adm .knob input[type=range]{width:100%;margin:0}
#adm .knob .help{margin:4px 0 2px;padding:6px 8px;background:#f4f3ef;border-radius:6px;color:#444;line-height:1.4}
#adm input,#adm select{width:100%;font:12px system-ui;padding:2px 4px;box-sizing:border-box}
#adm .btns{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px}#adm button{font:12px system-ui;padding:4px 8px}
#adm pre{margin:0;padding:6px 8px;white-space:pre-wrap;font:11px/1.35 ui-monospace,monospace;color:#444}
.tile.reveal{outline:3px dashed var(--accent);outline-offset:2px}`;
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };

// One setting: plain name, ⓘ (shows what it does), slider and number box kept in step.
function knob(parent, obj, key, [label, help, min, max, step]) {
  const w = el('div', 'knob'); const hd = el('div', 'hd'); hd.appendChild(el('b', '', label));
  const info = el('button', 'i', 'i'); info.type = 'button'; info.setAttribute('aria-label', `What “${label}” does`); info.setAttribute('aria-expanded', 'false'); hd.appendChild(info);
  const ctl = el('div', 'ctl');
  const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = obj[key]; r.setAttribute('aria-label', label);
  const nb = el('input'); nb.type = 'number'; nb.step = step; nb.value = obj[key]; nb.setAttribute('aria-label', `${label} value`);
  r.oninput = () => { obj[key] = +r.value; nb.value = r.value; };
  nb.onchange = () => { obj[key] = +nb.value; r.value = nb.value; };
  ctl.append(r, nb);
  const hp = el('p', 'help', `${help} (setting: ${key})`); hp.hidden = true;
  info.onclick = () => { hp.hidden = !hp.hidden; info.setAttribute('aria-expanded', String(!hp.hidden)); };
  w.append(hd, ctl, hp); parent.appendChild(w);
}

export function mountAdmin(S) {
  const st = el('style'); st.textContent = css; document.head.appendChild(st);
  const box = el('div'); box.id = 'adm'; document.body.appendChild(box);
  const start = document.documentElement.dataset.mode === 'complete' ? 'complete' : 'hard';
  const cfg = { preset: start, seed: 'dev-1', params: { ...NUM_DEFAULTS, ...PRESETS[start] } };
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
  btn(b1, 'Reveal answer', () => reveal());
  btn(b1, 'Practice board', () => import('./app.js').then((m) => playBoard(m.PRACTICE, 'practice', { practice: true })));

  const out = el('pre', '', 'Readouts appear here.'); sec('Solver readouts', true).appendChild(out);
  const params = sec('Generator settings', false);
  function drawParams() {
    params.querySelectorAll('details').forEach((n) => n.remove());
    for (const [name, keys] of Object.entries(GROUPS)) {
      const d = el('details'); d.appendChild(el('summary', '', name)); params.appendChild(d);
      for (const k of keys) if (k in cfg.params) knob(d, cfg.params, k, KNOBS[k]);
    }
  }
  drawParams();

  const describe = (b, ms) => {
    if (!b) return 'No board met the bar. Try more target digits, a shorter answer, or more board attempts.';
    const toks = b.solutionTokens || b.solution.map((c) => b.tiles[c]);
    const oc = opCounts(b.tiles);
    const P = { ...NUM_DEFAULTS, ...cfg.params }; const easyLen = Math.max(MIN_LINE - 1, Math.floor(toks.length * P.easyFrac));
    return [`target         ${b.target}`,
      b.complete ? `answer         uses all ${b.tiles.length} tiles; no other line of any length makes the target`
        : `answer         ${toks.length} of ${b.tiles.length} tiles; ${b.solutions ?? '?'} one-line answer${b.solutions === 1 ? '' : 's'}; no line of ${easyLen} tiles or fewer makes it`,
      `lines checked  ${b.searchSpace != null ? b.searchSpace.toLocaleString() : '—'}`,
      `fewest lines   ${b.multiLines ?? '?'} without the one-line answer`,
      `operators      + ${oc['+']}  − ${oc['−']}  × ${oc['×']}  ÷ ${oc['÷']}`,
      `grid           ${b.cols}×${b.rows}`, ms != null ? `gen time       ${(ms / 1000).toFixed(1)} s` : `gen time       precomputed`,
      b.attempt != null ? `attempt        ${b.attempt}` : '', `answer         ${formula(toks)} = ${b.target}`].filter(Boolean).join('\n');
  };
  let busy = false;
  S.onBoard = (b) => { if (!busy) out.textContent = describe(b, b.ms); }; // don't overwrite a running generate's progress
  if (S.board) S.onBoard(S.board);

  async function gen() {
    const p = cfg.params; const len = p.complete ? p.cols * p.rows : answerLength(p);
    busy = true; genB.disabled = true; out.textContent = `Generating ${cfg.preset} (${p.cols}×${p.rows}, ${p.complete ? 'answer through every tile' : `${len}-tile answer, ${p.targetDigits}-digit target`})…\nEasy, Medium and Hard take about a second, Complete 5–30 s.`;
    const t0 = performance.now(); const tick = setInterval(() => { out.textContent = out.textContent.replace(/\n⏱.*$/, '') + `\n⏱ ${((performance.now() - t0) / 1000).toFixed(0)} s`; }, 1000);
    try { const b = await genBoard(hashStr(String(cfg.seed)), cfg.params); clearInterval(tick); if (!b || !b.tiles) { out.textContent = describe(null); return; } busy = false; playBoard(b, 'custom'); }
    catch (e) { clearInterval(tick); out.textContent = 'Generator error: ' + e.message; }
    finally { busy = false; genB.disabled = false; }
  }
  function reveal() {
    if (!S.board?.solution) return;
    S.board.solution.forEach((c, k) => setTimeout(() => { view.tileEls[c].classList.add('reveal'); }, k * 120));
    setTimeout(() => view.tileEls.forEach((t) => t.classList.remove('reveal')), 4000 + S.board.solution.length * 120);
    toast(formula(S.board.solution.map((c) => S.board.tiles[c])) + ' = ' + S.board.target);
  }
}
