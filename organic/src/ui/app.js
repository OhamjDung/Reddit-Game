// Screens and flow: start -> (tutorial on first visit, or from "How to play") -> play -> result.
// Two kinds of play: the daily puzzles (scored, ranked, streaks) and random puzzles (just for practice, never submitted).
import { api } from '../backend/api.js';
import { makeLevel, makeDailyLevel, tutorialGen, TUTORIAL_STRAIN, branchNamed } from '../core/level.js';
import { seedFor, dateForDay, TIERS } from '../core/daily.js';
import { SCENES, SCENE_LABEL, SCENE_BLURB } from '../core/scenes.js';
import { FLOOR } from '../core/physics.js';
import { paletteFor } from '../render/palette.js';
import { fitView, drawTerrain, drawStructure, drawBoulder, makeBoulderShape } from '../render/draw.js';
import { Game } from './game.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

// mode: 'daily', 'random' or 'dev' (a puzzle built in the dev panel; never submitted).
// random = { scene, tier, seed, code, level, pristine, best }; dev = { label, restart(), best }
const state = { daily: null, tier: 'medium', mode: 'daily', random: null, levels: {}, pristine: {}, pars: {}, pal: null, inPractice: false, lastResult: null };
const game = new Game($('stage'), {
  onScore: (live, safe, settled) => setScore(live, settled),
  onBank: () => { const el = $('h-score').parentElement; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); if (state.inPractice) tutBank(); },
  onCut: (n) => onCut(n),
  onCreak: () => { if (state.inPractice) tutCreak(); },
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
// ?kind= and ?scene= are dev overrides; the table was not built for them, so its entries are ignored then
const kindOf = () => q.get('kind') || state.daily.generator;
// each level has its own scene (daily.js: sceneFor)
const sceneOf = (tier) => q.get('scene') || state.daily.tiers.find((x) => x.tier === tier).scene;

// "Medium · Bridge": the level's name and its scene, as shown in play, on the result card and in shared results
const dailyLabel = (tier) => (kindOf() === 'tree' ? NAMES[tier] : `${NAMES[tier]} · ${SCENE_LABEL[sceneOf(tier)]}`);

function levelFor(tier) {
  if (state.levels[tier]) return state.levels[tier];
  const d = state.daily; let t = d.tiers.find((x) => x.tier === tier);
  const kind = kindOf(), scene = sceneOf(tier);
  if (kind !== d.generator || scene !== t.scene) t = { ...t, sub: null, par: null };
  const L = t.sub != null ? makeLevel({ seed: seedFor(d.dayIndex, tier, t.sub), kind, scene, tier }) : makeDailyLevel({ dayIndex: d.dayIndex, tier, kind, scene });
  if (L.sub == null) L.sub = t.sub;
  state.levels[tier] = L; state.pristine[tier] = { snap: L.world.snapshot(), restY: L.restY };
  if (t.par != null) state.pars[tier] = t.par; else requestPar(tier, { dayIndex: d.dayIndex, tier, kind, scene, sub: L.sub ?? 0 });
  return L;
}
// par is keyed by daily tier ("medium") or by random puzzle ("rand:bridge-m-3kf9q")
const parKey = () => (state.mode === 'random' ? `rand:${state.random.code}` : state.mode === 'dev' ? 'dev' : state.tier);
function requestPar(key, msg) {
  if (state.pars[key] !== undefined) return;
  state.pars[key] = null;
  try {
    const w = new Worker(new URL('../core/par-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { state.pars[key] = e.data.par; w.terminate(); if (!$('result').classList.contains('hidden') && parKey() === key) $('r-par').textContent = pct(e.data.par); };
    w.postMessage(msg);
  } catch {}
}
function freshLevel(tier) {
  const L = levelFor(tier); const p = state.pristine[tier];
  L.world.restore(p.snap); L.restY = p.restY; L.world.restY = p.restY;
  return L;
}
const clearHash = () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); };

// ---------- start ----------
async function showStart() {
  game.stop(); clearHash(); state.inPractice = false;
  $('hud').classList.add('hidden'); $('tut').classList.add('hidden'); $('hint').classList.add('hidden'); $('done').classList.add('hidden'); $('result').classList.add('hidden');
  $('start').classList.remove('hidden');
  const d = state.daily;
  $('s-date').textContent = `Daily · ${fmtDate(d.dayIndex)}`;
  const bests = await api.getBests(d.dayIndex);
  const tiers = $('tiers'); tiers.innerHTML = '';
  for (const t of TIERS) {
    const b = document.createElement('button'); b.className = 'tier' + (bests[t] != null ? ' played' : '');
    const where = kindOf() === 'tree' ? 'Fig' : SCENE_LABEL[sceneOf(t)];
    b.innerHTML = `<span class="name">${NAMES[t]}<span class="scene">${where}</span></span><span class="best">${bests[t] != null ? `best ${pct(bests[t])}` : 'not played'}</span>`;
    b.onclick = () => choose(t);
    // the picture above shows the level under the pointer or keyboard focus (Medium until then)
    let wait; const show = () => { clearTimeout(wait); wait = setTimeout(() => drawThumb(t), 120); };
    b.onpointerenter = show; b.onfocus = show; b.onpointerleave = () => clearTimeout(wait);
    tiers.appendChild(b);
  }
  const rr = $('s-random'); rr.querySelectorAll('button').forEach((b) => b.remove());
  for (const t of TIERS) {
    const b = document.createElement('button'); b.className = 'link'; b.textContent = NAMES[t];
    b.onclick = () => chooseRandom(t);
    rr.appendChild(b);
  }
  const st = await api.getStreak();
  $('s-streak').textContent = st.current > 0 ? `${st.current}-day streak${st.playedToday ? '' : ' · play today to keep it'}` : '';
  drawThumb('medium');
}
function drawThumb(tier) {
  const cv = $('thumb'), ctx = cv.getContext('2d'); const d = Math.min(2, devicePixelRatio || 1);
  cv.width = 200 * d; cv.height = 154 * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  const L = levelFor(tier); const v = fitView(L.bounds, 200, 154, { padTop: 6, padBottom: 0, padX: 8, groundBand: (L.viewBand ?? 0.08) * 0.75 });
  const p = state.pristine[tier]; L.world.restore(p.snap);
  $('s-kind').textContent = kindOf() === 'tree' ? `Pictured · ${NAMES[tier]} · a strangler fig` : `Pictured · ${NAMES[tier]} · ${SCENE_BLURB[sceneOf(tier)] || 'a slime mold'}`;
  ctx.clearRect(0, 0, 200, 154); drawTerrain(ctx, v, state.pal, L.terrain || FLOOR); drawStructure(ctx, v, state.pal, L.world, L.kind, {}); drawBoulder(ctx, v, state.pal, L.world.boulder, makeBoulderShape(L.seed));
}

async function choose(tier) {
  state.tier = tier;
  if (!(await api.hasPracticed()) && !q.has('nopractice')) return startTutorial({ tier });
  startPlay(tier);
}
async function chooseRandom(tier) {
  state.tier = tier;
  if (!(await api.hasPracticed()) && !q.has('nopractice')) return startTutorial({ random: true });
  startRandom();
}

// ---------- tutorial ----------
// A short guided run on a small hand-built web (level.js: tutorialGen), the same for everyone. Each step marks
// one branch, and only that one can be broken. Together the steps show every rule: tapping, the score banking
// at rest, the glow (weight and strain), load moving after a cut, creaking and snapping, a chain of snaps, the
// stone falling, and Stop here. It runs before the first puzzle, and again from "How to play".
// state.next says where to go after it: { tier }, { random: true } or { home: true }.
const TUT_STEPS = [
  { branch: 'twig', say: 'Tap the marked twig to break it off. Nothing rests on it, so it’s safe.',
    after: 'Your score is how much of the web you’ve broken off. It only counts once everything has stopped moving.' },
  { branch: 'prop', say: 'The glow shows the stone’s weight. Bright and wide: that branch carries a lot. Red: it’s close to snapping. Now break the marked prop.',
    after: 'Its load moved onto the two legs, so they glow brighter now. Every cut moves load onto what is left.' },
  { branch: 'right leg', say: 'Now break the right leg. Only the hair-thin strand beside it will be left holding that side.' },
];
function startTutorial(next) {
  state.inPractice = true; state.next = next;
  const L = makeLevel({ seed: 7, kind: 'mold', tier: 'easy', gen: tutorialGen(), startUtil: TUTORIAL_STRAIN });
  $('start').classList.add('hidden'); $('result').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('done').classList.add('hidden'); $('hint').classList.add('hidden'); $('h-new').classList.add('gone');
  game.load(L, state.pal, { practice: true });
  state.tut = { step: 0, level: L, waiting: false, creaked: false };
  tutStep(0);
}
function tutSay(text, button) {
  $('tut').classList.remove('hidden'); $('tut-text').textContent = text;
  const b = $('tut-next'); b.hidden = !button; if (button) b.textContent = button;
}
function tutStep(i) {
  const T = state.tut; T.step = i; T.waiting = false;
  $('h-tier').textContent = `Tutorial · ${i + 1} of ${TUT_STEPS.length}`;
  game.guide = { only: branchNamed(T.level, TUT_STEPS[i].branch) };
  tutSay(TUT_STEPS[i].say);
}
// After the step's cut, no more taps until the player moves on. The step's explanation waits for the score to
// bank (the structure at rest), with a fallback in case it banks before the wait starts.
function tutCut() {
  const T = state.tut; game.guide = { only: -1 };
  if (TUT_STEPS[T.step].after) { T.waiting = true; setTimeout(tutBank, 2500); }
}
function tutBank() { const T = state.tut; if (state.inPractice && T?.waiting) { T.waiting = false; tutSay(TUT_STEPS[T.step].after, 'Next'); } }
function tutCreak() {
  const T = state.tut;
  if (T.step === TUT_STEPS.length - 1 && !T.creaked) { T.creaked = true; tutSay('Hear it creak? That strand is past its limit, and it’s about to snap…'); }
}
function tutEnd(r) {
  if (!r.failed || state.tut.step < TUT_STEPS.length - 1) { tutSay('It fell. Let’s try that again.'); setTimeout(() => { if (state.inPractice) startTutorial(state.next); }, 1500); return; }
  const next = state.next;
  tutSay(`One snap set off more, and the stone fell, so the run is over. You keep the ${pct(r.score)} you had before that cut. Before a risky cut, you can tap Stop here to keep your score.`,
    next.home ? 'Done' : next.random ? 'Play a random puzzle' : 'Play today’s puzzle');
}
$('tut-next').onclick = async () => {
  const T = state.tut;
  if (T.step < TUT_STEPS.length - 1) return tutStep(T.step + 1);
  state.inPractice = false; $('tut').classList.add('hidden'); await api.setPracticed();
  const next = state.next;
  if (next.home) showStart(); else if (next.random) startRandom(); else startPlay(next.tier);
};
$('s-howto').onclick = () => startTutorial({ home: true });
function hint(text, ms) {
  const h = $('hint'); h.textContent = text; h.classList.remove('hidden');
  clearTimeout(hint.t); if (ms) hint.t = setTimeout(() => h.classList.add('hidden'), ms);
}
function onCut() {
  if (state.inPractice) return tutCut();
  $('hint').classList.add('hidden');
}

// ---------- play ----------
function showHud(label) {
  $('start').classList.add('hidden'); $('result').classList.add('hidden'); $('hud').classList.remove('hidden'); $('done').classList.add('hidden');
  $('h-tier').textContent = label; $('h-new').classList.remove('gone'); $('tut').classList.add('hidden');
}
function startPlay(tier) {
  state.tier = tier; state.inPractice = false; state.mode = 'daily'; clearHash();
  showHud(dailyLabel(tier));
  game.load(freshLevel(tier), state.pal);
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
const retry = () => { if (state.inPractice) startTutorial(state.next); else if (state.mode === 'random') playRandom(); else if (state.mode === 'dev') state.dev.restart(); else startPlay(state.tier); };
$('h-restart').onclick = retry;
$('h-new').onclick = () => startRandom();

// ---------- random puzzles ----------
// A code like "bridge-m-3kf9q" names one puzzle: scene, difficulty (e/m/h) and seed in base 36.
// It goes in the address (#p=...), so reloading the page or sending the link plays the same puzzle again.
const TIER_LETTER = { easy: 'e', medium: 'm', hard: 'h' }, LETTER_TIER = { e: 'easy', m: 'medium', h: 'hard' };
const SEEDS = 36 ** 6; // codes stay at most six characters
const puzzleCode = (p) => `${p.scene}-${TIER_LETTER[p.tier]}-${p.seed.toString(36)}`;
function parseCode(c) {
  const m = /^([a-z]+)-([emh])-([0-9a-z]{1,6})$/.exec(c || '');
  return m && SCENES.includes(m[1]) ? { scene: m[1], tier: LETTER_TIER[m[2]], seed: parseInt(m[3], 36) } : null;
}
function randomSpec(tier) {
  const r = new Uint32Array(2); crypto.getRandomValues(r);
  return { scene: SCENES[r[0] % SCENES.length], tier, seed: r[1] % SEEDS };
}
// spec given (from a link): build exactly that puzzle. No spec: roll a new one, skipping seeds whose stone won't sit still.
function startRandom(spec) {
  game.stop(); state.inPractice = false;
  $('result').classList.add('hidden'); $('done').classList.add('hidden');
  hint('Growing a new puzzle…');
  setTimeout(() => {
    let sp = spec || randomSpec(state.tier), L = null;
    for (let k = 0; k < (spec ? 1 : 8); k++) {
      L = makeLevel({ seed: sp.seed, kind: 'mold', scene: sp.scene, tier: sp.tier });
      if (L.valid || spec) break;
      sp = { ...sp, seed: (sp.seed + 1) % SEEDS };
    }
    const code = puzzleCode(sp);
    state.mode = 'random'; state.tier = sp.tier;
    state.random = { ...sp, code, level: L, pristine: { snap: L.world.snapshot(), restY: L.restY }, best: null };
    history.replaceState(null, '', `${location.pathname}${location.search}#p=${code}`);
    requestPar(`rand:${code}`, { kind: 'mold', scene: sp.scene, tier: sp.tier, seed: sp.seed });
    $('hint').classList.add('hidden');
    playRandom();
  }, 40);
}
function playRandom() {
  const R = state.random, L = R.level;
  L.world.restore(R.pristine.snap); L.restY = R.pristine.restY; L.world.restY = R.pristine.restY;
  state.mode = 'random'; state.tier = R.tier;
  showHud(`${NAMES[R.tier]} · ${SCENE_LABEL[R.scene]} · ${R.code.split('-')[2]}`);
  game.load(L, state.pal);
}

// ---------- result ----------
// The result card has a daily layout (rank, streak, leaderboard, comment) and a random layout (puzzle code, new puzzle).
function resultLayout(random) {
  for (const id of ['r-rank-cell', 'r-streak-cell', 'r-board', 'r-flair', 'r-comment']) $(id).classList.toggle('gone', random);
  for (const id of ['r-code', 'r-new']) $(id).classList.toggle('gone', !random);
  document.querySelector('#result .stats').classList.toggle('two', random);
  $('r-tiers').textContent = random ? 'Daily puzzles' : 'Other levels';
}
function fillCommon(r, par) {
  $('r-score').textContent = Math.round(r.score * 100);
  // a score only banks once the structure is at rest, so 0% after several quick cuts means nothing settled in between
  $('r-sub').textContent = r.reason === 'stop' ? 'cleared, and it’s still standing' : r.score > 0 ? 'cleared before it gave way' : r.cuts.length <= 1 ? 'it gave way on the first cut' : 'it gave way before anything settled';
  const bar = $('r-bar'); bar.innerHTML = '';
  const filled = Math.round(r.score * 10), parI = par != null ? Math.round(par * 10) - 1 : -1;
  for (let i = 0; i < 10; i++) { const el = document.createElement('i'); if (i < filled) el.className = 'on'; if (i === parI) el.classList.add('par'); bar.appendChild(el); }
}
async function onEnd(r) {
  if (state.inPractice) return tutEnd(r);
  if (state.mode === 'random') return randomResult(r);
  if (state.mode === 'dev') return devResult(r);
  const d = state.daily, tier = state.tier;
  const res = await api.submitRun(d.dayIndex, tier, { cuts: r.cuts, score: r.score });
  state.lastResult = { ...r, ...res };
  resultLayout(false);
  $('r-kicker').textContent = `${dailyLabel(tier)} · ${fmtDate(d.dayIndex)}`;
  const par = state.pars[tier];
  fillCommon(r, par);
  $('r-par').textContent = pct(par); $('r-best').textContent = pct(res.best);
  $('r-rank').textContent = res.rank ? `#${res.rank}` : '—';
  const st = await api.getStreak(); $('r-streak').textContent = st.current || '—';
  const lb = await api.getLeaderboard(d.dayIndex, tier, 5);
  const ol = $('r-board'); ol.innerHTML = '';
  const row = (x, rank) => { const li = document.createElement('li'); if (x.me) li.className = 'me'; li.innerHTML = `<span><span class="n">${rank}</span>${x.me ? 'You' : x.user}</span><span class="s">${pct(x.score)}</span>`; return li; };
  lb.top.forEach((x, i) => ol.appendChild(row(x, i + 1)));
  if (lb.me && lb.me.rank > lb.top.length) { const g = document.createElement('li'); g.className = 'gap'; g.textContent = '···'; ol.appendChild(g); ol.appendChild(row(lb.me, lb.me.rank)); }
  const fl = await api.getFlair(); $('r-flair').innerHTML = `Your flair: <b>${fl.title}</b>`;
  $('result').classList.remove('hidden');
}
function randomResult(r) {
  const R = state.random;
  R.best = Math.max(R.best ?? 0, r.score);
  state.lastResult = { ...r, best: R.best };
  resultLayout(true);
  $('r-kicker').textContent = `Random · ${SCENE_LABEL[R.scene]} · ${NAMES[R.tier]}`;
  const par = state.pars[`rand:${R.code}`];
  fillCommon(r, par);
  $('r-par').textContent = par === null ? '…' : pct(par); $('r-best').textContent = pct(R.best);
  $('r-code').innerHTML = `Puzzle code <b>${R.code}</b> · ↻ replays it, and so does this page’s link`;
  $('result').classList.remove('hidden');
}
function devResult(r) {
  const D = state.dev; D.best = Math.max(D.best ?? 0, r.score);
  state.lastResult = { ...r, best: D.best };
  resultLayout(true); $('r-new').classList.add('gone');
  $('r-kicker').textContent = `Dev panel · ${D.label}`;
  const par = state.pars.dev;
  fillCommon(r, par);
  $('r-par').textContent = pct(par); $('r-best').textContent = pct(D.best);
  $('r-code').textContent = 'Built in the dev panel, not submitted. ↻ restarts it; “Run bot” in the panel sets par.';
  $('result').classList.remove('hidden');
}
function shareText() {
  const r = state.lastResult, par = state.pars[parKey()];
  const bar = Array.from({ length: 10 }, (_, i) => (i < Math.round(r.score * 10) ? '🟨' : '⬜')).join('');
  if (state.mode === 'random') {
    const R = state.random;
    return `Stonecradle · random ${SCENE_LABEL[R.scene].toLowerCase()} · ${NAMES[R.tier]}\n${pct(r.score)} cleared${par != null ? ` · par ${pct(par)}` : ''}\n${bar}\npuzzle ${R.code}`;
  }
  return `Stonecradle · ${fmtDate(state.daily.dayIndex)} · ${dailyLabel(state.tier)}\n${pct(r.score)} cleared${par != null ? ` · par ${pct(par)}` : ''}\n${bar}`;
}
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 1800); }
$('r-share').onclick = async () => {
  const text = shareText();
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { prompt('Copy your result', text); }
};
$('r-comment').onclick = async () => { await api.postResultComment(shareText(), state.lastResult?.image); toast('Posted to today’s thread'); };
$('r-again').onclick = retry;
$('r-new').onclick = () => startRandom();
$('r-tiers').onclick = () => showStart();

// ---------- boot ----------
(async function boot() {
  state.daily = await api.getDaily();
  // ?day=N: that day's real puzzles (same table entries and par as on the day itself)
  if (q.get('day')) state.daily = await api.getDaily(dateForDay(+q.get('day')));
  applyPalette(paletteFor(state.daily.paletteIndex));
  const linked = location.hash.startsWith('#p=') ? parseCode(location.hash.slice(3)) : null;
  await showStart();
  if (linked) startRandom(linked);
  if (q.has('admin')) import('./admin.js').then((m) => m.mountAdmin({ game, state, startPlay, applyPalette })).catch(() => {});
})();
