// Screens and flow: start -> (practice on first visit) -> play -> result.
import { api } from '../backend/api.js';
import { makeLevel, makeDailyLevel, practiceGen } from '../core/level.js';
import { seedFor, dateForDay, TIERS } from '../core/daily.js';
import { paletteFor } from '../render/palette.js';
import { fitView, drawGround, drawStructure, drawBoulder, makeBoulderShape } from '../render/draw.js';
import { Game } from './game.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const KIND_LABEL = { tree: 'Today · a strangler fig', mold: 'Today · a slime mold' };

const state = { daily: null, tier: 'medium', levels: {}, pristine: {}, pars: {}, pal: null, inPractice: false, lastResult: null, kind: 'tree' };
const game = new Game($('stage'), {
  onScore: (live, safe, settled) => setScore(live, settled),
  onBank: () => { const el = $('h-score').parentElement; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); },
  onCut: (n) => onCut(n),
  onEnd: (r) => onEnd(r),
  onFail: () => { $('done').classList.add('hidden'); },
});
window.__game = game; window.__state = state;

function applyPalette(pal) {
  state.pal = pal;
  const r = document.documentElement.style;
  r.setProperty('--bg', pal.bg); r.setProperty('--accent', pal.accent); r.setProperty('--ink', pal.ink); r.setProperty('--muted', pal.muted);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', pal.bg);
}

function fmtDate(dayIndex) { return dateForDay(dayIndex).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); }
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);

function levelFor(tier) {
  if (state.levels[tier]) return state.levels[tier];
  const d = state.daily; let t = d.tiers.find((x) => x.tier === tier);
  const kind = q.get('kind') || d.generator;
  // a forced structure kind (?kind=, dev only) is not what the table was built for, so ignore its entry
  if (kind !== d.generator) t = { ...t, sub: null, par: null };
  const L = t.sub != null ? makeLevel({ seed: seedFor(d.dayIndex, tier, t.sub), kind, tier }) : makeDailyLevel({ dayIndex: d.dayIndex, tier, kind });
  if (L.sub == null) L.sub = t.sub;
  state.levels[tier] = L; state.pristine[tier] = { snap: L.world.snapshot(), restY: L.restY };
  if (t.par != null) state.pars[tier] = t.par; else requestPar(tier, kind, L.sub ?? 0);
  return L;
}
function requestPar(tier, kind, sub) {
  if (state.pars[tier] !== undefined) return;
  state.pars[tier] = null;
  try {
    const w = new Worker(new URL('../core/par-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { state.pars[tier] = e.data.par; w.terminate(); if (!$('result').classList.contains('hidden') && state.tier === tier) $('r-par').textContent = pct(e.data.par); };
    w.postMessage({ dayIndex: state.daily.dayIndex, tier, kind, sub });
  } catch {}
}
function freshLevel(tier) {
  const L = levelFor(tier); const p = state.pristine[tier];
  L.world.restore(p.snap); L.restY = p.restY; L.world.restY = p.restY;
  return L;
}

// ---------- start ----------
async function showStart() {
  game.stop();
  $('hud').classList.add('hidden'); $('hint').classList.add('hidden'); $('done').classList.add('hidden'); $('result').classList.add('hidden');
  $('start').classList.remove('hidden');
  const d = state.daily;
  $('s-date').textContent = `Daily · ${fmtDate(d.dayIndex)}`;
  $('s-kind').textContent = KIND_LABEL[q.get('kind') || d.generator];
  const bests = await api.getBests(d.dayIndex);
  const tiers = $('tiers'); tiers.innerHTML = '';
  for (const t of TIERS) {
    const b = document.createElement('button'); b.className = 'tier' + (bests[t] != null ? ' played' : '');
    b.innerHTML = `<span class="name">${NAMES[t]}</span><span class="best">${bests[t] != null ? `best ${pct(bests[t])}` : 'not played'}</span>`;
    b.onclick = () => choose(t);
    tiers.appendChild(b);
  }
  const st = await api.getStreak();
  $('s-streak').textContent = st.current > 0 ? `${st.current}-day streak${st.playedToday ? '' : ' · play today to keep it'}` : '';
  drawThumb();
}
function drawThumb() {
  const cv = $('thumb'), ctx = cv.getContext('2d'); const d = Math.min(2, devicePixelRatio || 1);
  cv.width = 200 * d; cv.height = 154 * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  const L = levelFor('medium'); const v = fitView(L.bounds, 200, 154, { padTop: 6, padBottom: 0, padX: 8, groundBand: 0.06 });
  const p = state.pristine.medium; L.world.restore(p.snap);
  ctx.clearRect(0, 0, 200, 154); drawGround(ctx, v, state.pal); drawStructure(ctx, v, state.pal, L.world, L.kind, {}); drawBoulder(ctx, v, state.pal, L.world.boulder, makeBoulderShape(L.seed));
}

async function choose(tier) {
  state.tier = tier;
  if (!(await api.hasPracticed()) && !q.has('nopractice')) return startPractice(tier);
  startPlay(tier);
}

// ---------- practice ----------
function startPractice(nextTier) {
  state.inPractice = true; state.nextTier = nextTier;
  const L = makeLevel({ seed: 7, kind: 'tree', tier: 'easy', gen: practiceGen(), startUtil: 0.55 });
  L.kind = 'tree';
  $('start').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('h-tier').textContent = 'Warm-up';
  hint('Tap a branch to break it. Keep the stone up.');
  game.load(L, state.pal, { practice: true });
}
function hint(text, ms) {
  const h = $('hint'); h.textContent = text; h.classList.remove('hidden');
  clearTimeout(hint.t); if (ms) hint.t = setTimeout(() => h.classList.add('hidden'), ms);
}
function onCut(n) {
  if (state.inPractice) {
    if (n === 1) hint('Load moves to what’s left. Redder means closer to snapping.');
    if (n === 3) practiceDone();
    return;
  }
  $('hint').classList.add('hidden');
}
async function practiceDone() {
  if (!state.inPractice) return;
  state.inPractice = false; await api.setPracticed();
  hint('That’s the idea. Now today’s puzzle.');
  setTimeout(() => { $('hint').classList.add('hidden'); startPlay(state.nextTier); }, 1600);
}

// ---------- play ----------
function startPlay(tier) {
  state.tier = tier; state.inPractice = false;
  $('start').classList.add('hidden'); $('result').classList.add('hidden'); $('hud').classList.remove('hidden'); $('done').classList.add('hidden');
  $('h-tier').textContent = NAMES[tier];
  const L = freshLevel(tier);
  game.load(L, state.pal);
}
let lastShown = -1;
function setScore(live, settled) {
  const n = Math.round(live * 100);
  if (n !== lastShown) { $('h-score').textContent = n; lastShown = n; }
  $('h-score').parentElement.classList.toggle('unsettled', !settled && live > 0);
  const canStop = !state.inPractice && game.run && game.run.safe > 0 && !game.run.failed && !game.ended;
  $('done').classList.toggle('hidden', !canStop);
}
$('done').onclick = () => game.finish('stop');
$('h-back').onclick = () => showStart();
$('h-restart').onclick = () => { if (state.inPractice) startPractice(state.nextTier); else startPlay(state.tier); };

// ---------- result ----------
async function onEnd(r) {
  if (state.inPractice) { if (r.failed) { hint('It fell. That’s how you lose a run. Let’s go again.'); setTimeout(() => startPractice(state.nextTier), 1500); } return; }
  const d = state.daily, tier = state.tier;
  const res = await api.submitRun(d.dayIndex, tier, { cuts: r.cuts, score: r.score });
  state.lastResult = { ...r, ...res };
  $('r-kicker').textContent = `${NAMES[tier]} · ${fmtDate(d.dayIndex)}`;
  $('r-score').textContent = Math.round(r.score * 100);
  $('r-sub').textContent = r.reason === 'stop' ? 'cleared, and it’s still standing' : r.score > 0 ? 'cleared before it gave way' : 'it gave way on the first cut';
  const par = state.pars[tier];
  $('r-par').textContent = pct(par); $('r-best').textContent = pct(res.best);
  $('r-rank').textContent = res.rank ? `#${res.rank}` : '—';
  const st = await api.getStreak(); $('r-streak').textContent = st.current || '—';
  const bar = $('r-bar'); bar.innerHTML = '';
  const filled = Math.round(r.score * 10), parI = par != null ? Math.round(par * 10) - 1 : -1;
  for (let i = 0; i < 10; i++) { const el = document.createElement('i'); if (i < filled) el.className = 'on'; if (i === parI) el.classList.add('par'); bar.appendChild(el); }
  const lb = await api.getLeaderboard(d.dayIndex, tier, 5);
  const ol = $('r-board'); ol.innerHTML = '';
  const row = (x, rank) => { const li = document.createElement('li'); if (x.me) li.className = 'me'; li.innerHTML = `<span><span class="n">${rank}</span>${x.me ? 'You' : x.user}</span><span class="s">${pct(x.score)}</span>`; return li; };
  lb.top.forEach((x, i) => ol.appendChild(row(x, i + 1)));
  if (lb.me && lb.me.rank > lb.top.length) { const g = document.createElement('li'); g.className = 'gap'; g.textContent = '···'; ol.appendChild(g); ol.appendChild(row(lb.me, lb.me.rank)); }
  const fl = await api.getFlair(); $('r-flair').innerHTML = `Your flair: <b>${fl.title}</b>`;
  $('result').classList.remove('hidden');
}
function shareText() {
  const r = state.lastResult, d = state.daily, par = state.pars[state.tier];
  const sq = state.levels[state.tier]?.kind === 'mold' ? '🟨' : '🟫';
  const bar = Array.from({ length: 10 }, (_, i) => (i < Math.round(r.score * 10) ? sq : '⬜')).join('');
  return `Stonecradle · ${fmtDate(d.dayIndex)} · ${NAMES[state.tier]}\n${pct(r.score)} cleared${par != null ? ` · par ${pct(par)}` : ''}\n${bar}`;
}
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 1800); }
$('r-share').onclick = async () => {
  const text = shareText();
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { prompt('Copy your result', text); }
};
$('r-comment').onclick = async () => { await api.postResultComment(shareText(), state.lastResult?.image); toast('Posted to today’s thread'); };
$('r-again').onclick = () => startPlay(state.tier);
$('r-tiers').onclick = () => showStart();

// ---------- boot ----------
(async function boot() {
  state.daily = await api.getDaily();
  // ?day=N: that day's real puzzles (same table entries and par as on the day itself)
  if (q.get('day')) state.daily = await api.getDaily(dateForDay(+q.get('day')));
  applyPalette(paletteFor(state.daily.paletteIndex));
  await showStart();
  if (q.has('admin')) import('./admin.js').then((m) => m.mountAdmin({ game, state, startPlay, applyPalette })).catch(() => {});
})();
