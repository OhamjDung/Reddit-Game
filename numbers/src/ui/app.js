// Primeline: screens, practice, play loop, result card.
// complete.html sets <html data-mode="complete">: one board a day whose only one-line answer uses every tile.
import { api } from '../backend/api.js';
import { dateForDay, TIERS } from '../core/daily.js';
import { isOp, formula, chain, apply } from '../core/evaluate.js';
import { NUM_TIERS, COMPLETE } from '../core/generator.js';
import { BoardView } from './board.js';
import { paletteFor, applyPalette } from './palette.js';
import { sfx } from './sfx.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const TIER_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard', practice: 'Warm-up', custom: 'Custom', complete: 'Complete' };
const MODE = document.documentElement.dataset.mode === 'complete' ? 'complete' : 'daily';
const isComplete = () => S.tier === 'complete' || !!S.board?.complete; // today's Complete board, or one made in the dev panel
const EMOJI = { '#2f6f5e': '🟩', '#b5523b': '🟥', '#3b5c7a': '🟦', '#8a5a2b': '🟫', '#6a4f8a': '🟪', '#a8455a': '🟥', '#4d6a2f': '🟩', '#2f6680': '🟦' };
export const PRACTICE = { cols: 3, rows: 3, tiles: ['1', '+', '7', '5', '×', '3', '2', '−', '9'], target: 8, solution: [0, 1, 2], solutions: 2, searchSpace: 0 };

const S = { daily: null, tier: null, board: null, won: false, practice: false, worker: null, genId: 0 };
export const state = S;

const view = new BoardView($('board'), $('paths'), {
  onPath: (toks, r, base) => showLive(toks, r, base),
  onPointer: (pt, on) => moveLive(pt, on),
  onCommit: (line) => { sfx.commit(); renderBuilt(line); checkWin(); },
  onReopen: () => renderBuilt(),
  onRefuse: (why) => { sfx.refuse(); hint({ opStart: 'The first line starts on a number', chainNegative: 'That takes the number below zero', divZero: 'You can’t divide by zero', big: 'That number is too big', used: 'That tile is already in a line', doubleOp: 'Two signs in a row don’t work', negative: 'A line can’t end below zero', short: 'Lines need at least 3 tiles', endsOnOp: 'End a line on a number' }[why]); },
});
export { view };

// ---------- helpers
function fmtDate(day) { return dateForDay(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); }
function show(id) { for (const s of ['start', 'play', 'result']) $(s).classList.toggle('hidden', s !== id); }
let toastT; export function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800); }
let hintT; function hint(msg) { if (!msg) return; const h = $('hint'); h.textContent = msg; h.classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('on'), 1600); }
function inflate(b) { return b && { ...b, tiles: Array.isArray(b.tiles) ? b.tiles : [...b.tiles] }; }
// What the committed lines build (null while a line that starts on a sign has no number before it).
function built() { return chain(view.lines.map((l) => l.tokens)); }
function builtString() { return built().built; }

// ---------- live value bubble near the finger
// A line that starts on a sign shows what it does to the number before it: "36 ×", then "× 4 +", then "× 5 → 180".
function showLive(toks, r, base) {
  const el = $('live');
  if (!toks.length || !r || (r.value === null && !r.sign)) { el.classList.remove('on'); return; }
  let text = r.pendingOp ? `${r.value} ${r.pendingOp}` : String(r.value), neg = r.value < 0;
  if (r.sign) {
    const v = r.value === null || r.pendingOp ? undefined : r.sign === '÷' && r.value === 0 ? null : apply(base, r.sign, r.value);
    text = r.value === null ? `${base} ${r.sign}` : `${r.sign} ${text}${v === undefined ? '' : ` → ${v ?? '?'}`}`;
    neg = r.value < 0 || v === null || v < 0;
  }
  el.textContent = text;
  el.classList.toggle('neg', neg);
  el.classList.add('on');
  sfx.step();
}
function moveLive(pt, on) {
  const el = $('live');
  if (!on || !pt) { el.classList.remove('on'); return; }
  const x = Math.max(40, Math.min(innerWidth - 40, pt[0])), y = Math.max(30, pt[1] - 46);
  el.style.left = x + 'px'; el.style.top = y + 'px';
}

// ---------- chips (one per number written: a line, plus the lines after it that start on a sign)
function renderBuilt(newLine) {
  const box = $('p-built'); box.innerHTML = '';
  if (!view.lines.length) { box.innerHTML = '<span class="empty">&nbsp;</span>'; }
  const ni = newLine ? view.lines.indexOf(newLine) : -1;
  built().groups.forEach((g, k) => {
    const first = view.lines[g.lines[0]], last = g.lines[g.lines.length - 1];
    // the working, e.g. "12 × 3 + 5", when the number was changed by lines that start on a sign
    const work = [first.sign ? '' : String(first.value), ...g.steps.map((st) => `${st.sign} ${st.value}`)].filter(Boolean).join(' ');
    const c = document.createElement('button'); c.className = 'chip' + (g.error ? ' ghost' : '') + (g.lines.includes(ni) ? ' enter' : '');
    c.style.setProperty('--c', first.color); c.textContent = g.error ? '?' : g.value;
    if (g.steps.length) { const sm = document.createElement('small'); sm.textContent = work; c.appendChild(sm); }
    const say = g.steps.length ? `${work} = ${g.error ? '?' : g.value}` : `${formula(first.tokens)} = ${g.value}`;
    c.title = say + (g.steps.length ? ' — tap to take back the last line' : ' — tap to remove');
    c.setAttribute('aria-label', `Number ${k + 1}: ${say}. Tap to take back ${g.steps.length ? 'the last line' : 'this line'}.`);
    c.onclick = () => { if (S.won) return; view.removeLine(last); sfx.remove(); renderBuilt(); updateLines(); };
    box.appendChild(c);
    if (g.lines.includes(ni)) flyIn(c, newLine);
  });
  updateLines();
}
// The new chip starts on top of the line's last tile and springs up into the row.
function flyIn(chip, line) {
  const from = view.tileEls[line.cells[line.cells.length - 1]].getBoundingClientRect();
  const to = chip.getBoundingClientRect();
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  chip.classList.remove('enter');
  chip.style.transition = 'none'; chip.style.transform = `translate(${dx}px, ${dy}px) scale(.7)`; chip.style.opacity = '.4';
  void chip.offsetWidth;
  chip.style.transition = ''; chip.style.transform = ''; chip.style.opacity = '';
}
function updateLines() {
  const n = view.lines.length, t = String(S.board.target), b = builtString();
  let msg = n ? `${n} line${n > 1 ? 's' : ''}` : (S.practice ? 'Drag 1 → + → 7' : isComplete() ? 'One line can use every tile' : 'Draw a line through the tiles');
  if (n && b === null) msg += ' · a line that starts on a sign needs a number before it';
  else if (n && !t.startsWith(b)) msg += ' · tap a number to take it back, or start a line on a sign';
  else if (n === 1 && !S.won && !S.practice) msg += ' · start a line on a sign to work on this number';
  else if (n && !S.won && !S.practice) msg += ' · press a line’s end to keep drawing it';
  $('p-lines').textContent = msg;
}

// ---------- win
async function checkWin() {
  if (builtString() !== String(S.board.target)) return;
  S.won = true; view.enabled = false;
  const n = view.lines.length;
  $('p-target').classList.add('won');
  n === 1 ? sfx.perfect() : sfx.win();
  view.wave();
  if (S.practice) { await api.setPracticed(); setTimeout(() => { toast('Nice. Now today’s puzzle.'); startTier(S.afterPractice || 'easy'); }, 1100); return; }
  const res = S.tier === 'custom' ? { lines: n, best: n, tries: 1, rank: null, total: null, isNewBest: false } : await api.submitRun(S.daily.dayIndex, S.tier, { lines: view.lines.map((l) => l.cells) });
  setTimeout(() => showResult(res), 1150);
}

async function showResult(res) {
  const n = res.lines, perfect = n === 1;
  $('r-kicker').textContent = `${TIER_NAME[S.tier]} · ${fmtDate(S.daily.dayIndex)}`;
  $('r-target').textContent = S.board.target;
  const every = isComplete();
  $('r-big').textContent = perfect ? 'One line.' : `${n} lines`;
  $('r-sub').textContent = perfect ? (every ? 'Every tile in one line. It’s the only one there is.' : 'The cleanest solve there is.')
    : every ? 'One line through every tile makes it. Can you find it?' : res.isNewBest ? 'New best. A one-line solve exists — can you find it?' : 'A one-line solve exists. Can you find it?';
  // a line that starts on a sign reads as a sum on the number before it: "12 × (4 + 1) = 60"
  const { after } = built();
  $('r-lines').innerHTML = view.lines.map((l, i) => {
    const own = formula(l.sign ? l.tokens.slice(1) : l.tokens);
    const text = l.sign ? `${after[i - 1]} ${l.sign} ${l.tokens.slice(1).some(isOp) ? `(${own})` : own}` : own;
    return `<span style="--c:${l.color}">${text} = <b>${after[i]}</b></span>`;
  }).join('');
  $('r-best').textContent = res.best ?? '—';
  $('r-rank').textContent = res.rank ? `#${res.rank}` : '—';
  $('r-tries').textContent = res.tries ?? '—';
  const st = await api.getStreak(); $('r-streak').textContent = st.current;
  const ol = $('r-board'); ol.innerHTML = '';
  if (S.tier !== 'custom') {
    const lb = await api.getLeaderboard(S.daily.dayIndex, S.tier, 5);
    const rows = lb.top.map((r, i) => ({ ...r, rank: i + 1 }));
    if (lb.me && lb.me.rank > rows.length) rows.push({ gap: true }, lb.me);
    for (const r of rows) {
      const li = document.createElement('li');
      if (r.gap) { li.className = 'gap'; li.textContent = '···'; }
      else { li.className = r.me ? 'me' : ''; li.innerHTML = `<span class="n">${r.rank}</span><span>${r.me ? 'you' : 'u/' + r.user}</span><b>${r.score} line${r.score > 1 ? 's' : ''}</b>`; }
      ol.appendChild(li);
    }
  }
  const f = await api.getFlair(); $('r-flair').textContent = `Flair: ${f.title}`;
  S.lastResult = res;
  $('result').classList.remove('hidden');
}

function shareText() {
  const n = view.lines.length;
  const squares = view.lines.map((l) => EMOJI[l.color] || '⬜').join('');
  const title = S.tier === 'complete' ? `Primeline Complete · ${fmtDate(S.daily.dayIndex)}` : `Primeline · ${fmtDate(S.daily.dayIndex)} · ${TIER_NAME[S.tier]}`;
  return `${title}\n${S.board.target} in ${n} line${n > 1 ? 's' : ''}${n === 1 ? ' ⭐' : ''}\n${squares}`;
}
$('r-share').onclick = async () => {
  const text = shareText();
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch {}
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { toast(text.split('\n')[1]); }
};
$('r-comment').onclick = async () => { await api.postResultComment(shareText()); toast('Posted as a comment'); $('r-comment').disabled = true; };
$('r-again').onclick = () => { $('result').classList.add('hidden'); restart(); };
$('r-tiers').onclick = () => { $('result').classList.add('hidden'); goStart(); };

// ---------- play
function restart() {
  S.won = false; view.enabled = true; view.clear(); $('p-target').classList.remove('won'); renderBuilt();
}
export function playBoard(board, tier, { practice = false } = {}) {
  S.board = board; S.tier = tier; S.practice = practice; S.won = false;
  $('p-tier').textContent = TIER_NAME[tier] + (practice ? '' : ` · ${fmtDate(S.daily.dayIndex)}`);
  $('p-target').textContent = board.target; $('p-target').classList.remove('won');
  $('result').classList.add('hidden'); $('r-comment').disabled = false;
  show('play');
  view.enabled = true;
  view.setBoard(board, { colorOffset: practice ? 0 : (S.daily.dayIndex % 3) });
  renderBuilt();
  S.onBoard?.(board);
}
function genBoard(seed, params) {
  if (!S.worker) S.worker = new Worker(new URL('../core/gen-worker.js', import.meta.url), { type: 'module' });
  const id = ++S.genId;
  return new Promise((res, rej) => {
    const h = (e) => { if (e.data.id !== id) return; S.worker.removeEventListener('message', h); e.data.error ? rej(new Error(e.data.error)) : res({ ...e.data.board, ms: e.data.ms }); };
    S.worker.addEventListener('message', h); S.worker.postMessage({ id, seed, params });
  });
}
export { genBoard };
async function startTier(tier) {
  const t = tier === 'complete' ? S.daily.complete : S.daily.tiers.find((x) => x.tier === tier);
  let board = inflate(t.board);
  if (!board) {
    show('play'); $('p-target').textContent = '…'; $('p-lines').textContent = 'Building today’s board…';
    board = await genBoard(t.seed, tier === 'complete' ? { ...COMPLETE, complete: true } : NUM_TIERS[tier]);
  }
  playBoard(board, tier);
}
$('p-back').onclick = () => goStart();
$('p-restart').onclick = () => { if (!S.won) restart(); };

// ---------- start
async function goStart() {
  show('start');
  $('s-date').textContent = `Daily · ${fmtDate(S.daily.dayIndex)}`;
  const bests = await api.getBests(S.daily.dayIndex);
  const box = $('tiers'); box.innerHTML = '';
  for (const t of MODE === 'complete' ? ['complete'] : TIERS) {
    const b = document.createElement('button'); b.className = 'tier' + (bests[t] != null ? ' played' : '');
    const info = (t === 'complete' ? S.daily.complete : S.daily.tiers.find((x) => x.tier === t)).board;
    b.innerHTML = `<span class="name">${t === 'complete' ? 'Play' : TIER_NAME[t]}</span><span class="best">${bests[t] != null ? `best ${bests[t]} line${bests[t] > 1 ? 's' : ''}` : info ? `make ${info.target}` : 'play'}</span>`;
    b.onclick = async () => {
      if (!(await api.hasPracticed()) && !Q.has('nopractice')) { S.afterPractice = t; playBoard(PRACTICE, 'practice', { practice: true }); }
      else startTier(t);
    };
    box.appendChild(b);
  }
  // link to the other version (Complete is only offered when today has a board for it)
  $('s-other')?.classList.toggle('hidden', MODE === 'daily' && !S.daily.complete?.board);
  const st = await api.getStreak();
  $('s-streak').textContent = st.current ? `${st.current}-day streak${st.playedToday ? '' : ' · play today to keep it'}` : '';
  // mini preview: a 4×4 corner of today's medium (or Complete) board
  const m = inflate(MODE === 'complete' ? S.daily.complete?.board : S.daily.tiers[1].board) || PRACTICE; const mini = $('s-mini'); mini.innerHTML = '';
  const sol = new Set((m.solution || []).slice(0, 3));
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const i = y * m.cols + x; const t = m.tiles[i] ?? ''; const e = document.createElement('i');
    e.textContent = t; if (isOp(t)) e.className = 'op'; if (y === 1 && x < 3) e.classList.add('on'); mini.appendChild(e);
  }
}

// ---------- boot
(async function boot() {
  const day = Q.has('day') ? new Date(Date.UTC(2026, 0, 1) + +Q.get('day') * 86400000) : new Date();
  S.daily = await api.getDaily(day);
  applyPalette(paletteFor(S.daily.dayIndex));
  if (Q.has('admin')) import('./admin.js').then((m) => m.mountAdmin(S));
  if (Q.has('tier')) startTier(Q.get('tier')); else goStart();
})();
