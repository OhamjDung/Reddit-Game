// Development-only admin panel (?admin=1). Not shipped in the submission build (tools/build.mjs deletes it).
// Every generator, physics and rule parameter, in foldable sections, plus boulder pick-up/place and the bot.
import { TREE_DEFAULTS } from '../core/gen-tree.js';
import { MOLD_DEFAULTS } from '../core/gen-mold.js';
import { PHYS_DEFAULTS } from '../core/physics.js';
import { RULES, TIER_PARAMS, makeLevel } from '../core/level.js';
import { runBot } from '../core/bot.js';
import { PALETTES, paletteFor } from '../render/palette.js';

const css = `
#adm{position:fixed;right:8px;top:60px;z-index:20;width:270px;max-height:calc(100dvh - 76px);overflow:auto;background:rgba(255,255,255,.94);border:1px solid rgba(0,0,0,.15);border-radius:10px;font:12px/1.3 system-ui;color:#222;box-shadow:0 8px 30px rgba(0,0,0,.12)}
#adm.min{width:auto} #adm.min>*:not(.top){display:none}
#adm .top{display:flex;justify-content:space-between;align-items:center;padding:6px 8px;font-weight:600;border-bottom:1px solid #eee;cursor:pointer;position:sticky;top:0;background:#fff}
#adm details{border-bottom:1px solid #eee}#adm summary{padding:6px 8px;cursor:pointer;font-weight:600}
#adm .row{display:grid;grid-template-columns:1fr 84px;gap:4px;padding:2px 8px;align-items:center}
#adm input,#adm select{width:100%;font:12px system-ui;padding:2px 4px}
#adm .btns{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px}#adm button{font:12px system-ui;padding:4px 8px}
#adm pre{margin:0;padding:6px 8px;white-space:pre-wrap;font:11px/1.35 ui-monospace,monospace;color:#444}`;

export function mountAdmin({ game, state, startPlay, applyPalette }) {
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'adm'; document.body.appendChild(box);
  const cfg = { kind: new URL(location.href).searchParams.get('kind') || state.daily.generator, tier: 'medium', seed: 1, palette: state.daily.paletteIndex % PALETTES.length, startUtil: TIER_PARAMS.medium.startUtil,
    tree: { ...TREE_DEFAULTS, ...TIER_PARAMS.medium.tree }, mold: { ...MOLD_DEFAULTS, ...TIER_PARAMS.medium.mold }, phys: { ...PHYS_DEFAULTS }, rules: { ...RULES } };
  const top = el('div', 'top', 'Admin ▾'); top.onclick = () => box.classList.toggle('min'); box.appendChild(top);
  const sec = (title, open) => { const d = document.createElement('details'); if (open) d.open = true; d.appendChild(el('summary', '', title)); box.appendChild(d); return d; };
  const num = (parent, obj, key, step) => {
    const r = el('div', 'row'); r.appendChild(el('label', '', key));
    const i = document.createElement('input'); i.type = 'number'; i.value = obj[key]; i.step = step || (Math.abs(obj[key]) >= 100 ? 'any' : 0.01);
    i.onchange = () => { obj[key] = +i.value; }; r.appendChild(i); parent.appendChild(r);
  };
  const sel = (parent, label, opts, get, set) => {
    const r = el('div', 'row'); r.appendChild(el('label', '', label)); const s = document.createElement('select');
    opts.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; s.appendChild(o); });
    s.value = get(); s.onchange = () => set(s.value); r.appendChild(s); parent.appendChild(r);
  };

  // Day: step through days. Reloads the page on that day with the dev panel still open.
  const dsec = sec('Day', true); const drow = el('div', 'btns'); dsec.appendChild(drow);
  const goDay = (di, more = {}) => { const u = new URL(location.href); u.searchParams.set('admin', '1'); u.searchParams.set('day', di); for (const [k, v] of Object.entries(more)) v == null ? u.searchParams.delete(k) : u.searchParams.set(k, v); location.href = u.href; };
  const curDay = state.daily.dayIndex;
  const todayDay = Math.round((Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - Date.UTC(2026, 0, 1)) / 86400000);
  btn(drow, '◀', () => goDay(curDay - 1));
  drow.appendChild(el('span', '', new Date(Date.UTC(2026, 0, 1) + curDay * 86400000).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) + (curDay === todayDay ? ' (today)' : '')));
  btn(drow, '▶', () => goDay(curDay + 1));
  btn(drow, 'Today', () => goDay(todayDay));
  const scheduled = state.daily.dayIndex % 2 === 0 ? 'tree' : 'mold'; const forced = new URL(location.href).searchParams.get('kind');
  sel(dsec, 'structure', [['', `as scheduled (${scheduled === 'tree' ? 'tree' : 'slime mold'})`], ['tree', 'fusing tree'], ['mold', 'slime mold']], () => forced || '', (v) => goDay(curDay, { kind: v || null }));

  const g = sec('Level', true);
  sel(g, 'generator', [['tree', 'fusing tree'], ['mold', 'slime mold']], () => cfg.kind, (v) => (cfg.kind = v));
  sel(g, 'tier preset', [['easy', 'easy'], ['medium', 'medium'], ['hard', 'hard']], () => cfg.tier, (v) => { cfg.tier = v; Object.assign(cfg.tree, TREE_DEFAULTS, TIER_PARAMS[v].tree); Object.assign(cfg.mold, MOLD_DEFAULTS, TIER_PARAMS[v].mold); cfg.startUtil = TIER_PARAMS[v].startUtil; rebuildParamSections(); });
  num(g, cfg, 'seed', 1); num(g, cfg, 'startUtil');
  sel(g, 'palette', PALETTES.map((p, i) => [i, p.name]), () => cfg.palette, (v) => { cfg.palette = +v; applyPalette(paletteFor(+v)); game.pal = paletteFor(+v); });
  const btns = el('div', 'btns'); g.appendChild(btns);
  btn(btns, 'Generate', () => load());
  btn(btns, 'Restart', () => { if (cur) { cur.world.restore(curSnap); game.load(cur, game.pal); } });
  btn(btns, 'Daily view', () => { startPlay(state.tier); });
  const tools = sec('Tools', true); const tb = el('div', 'btns'); tools.appendChild(tb);
  const drag = btn(tb, 'Move stone: off', () => { game.admin.dragBoulder = !game.admin.dragBoulder; drag.textContent = `Move stone: ${game.admin.dragBoulder ? 'on' : 'off'}`; });
  btn(tb, 'Run bot (par)', () => { if (!cur) return; const L = makeLevel(levelArgs()); out.textContent = 'running bot…'; setTimeout(() => { const t0 = performance.now(); const r = runBot(L); botCuts = r.cuts; out.textContent = `par ${(r.par * 100).toFixed(1)}%  cuts ${r.cuts.length}  ${(performance.now() - t0).toFixed(0)}ms`; }, 30); });
  btn(tb, 'Replay bot', () => { if (!cur || !botCuts) return; cur.world.restore(curSnap); game.load(cur, game.pal); const base = cur.world.step; const cuts = botCuts.slice(); const t = setInterval(() => { while (cuts.length && cuts[0][0] <= cur.world.step - base + 60) { const c = cuts.shift(); game.run.cut(c[1]); } if (!cuts.length || game.run.failed) clearInterval(t); }, 16); });
  btn(tb, 'Pause', () => { game.paused = !game.paused; });
  const out = el('pre', '', ''); tools.appendChild(out);
  let paramSecs = [];
  function rebuildParamSections() {
    paramSecs.forEach((s) => s.remove()); paramSecs = [];
    const a = sec('Tree generator'); Object.keys(cfg.tree).forEach((k) => num(a, cfg.tree, k));
    const b = sec('Slime-mold generator'); Object.keys(cfg.mold).forEach((k) => num(b, cfg.mold, k));
    const c = sec('Physics'); Object.keys(cfg.phys).forEach((k) => num(c, cfg.phys, k));
    const d = sec('Fail rules'); Object.keys(cfg.rules).forEach((k) => num(d, cfg.rules, k));
    paramSecs = [a, b, c, d];
  }
  rebuildParamSections();
  let cur = null, curSnap = null, botCuts = null;
  const levelArgs = () => ({ seed: cfg.seed, kind: cfg.kind, tier: cfg.tier, startUtil: cfg.startUtil, genParams: cfg.kind === 'tree' ? cfg.tree : cfg.mold, physParams: cfg.phys });
  function load() {
    Object.assign(RULES, cfg.rules);
    const t0 = performance.now(); cur = makeLevel(levelArgs()); curSnap = cur.world.snapshot(); botCuts = null;
    document.getElementById('start').classList.add('hidden'); document.getElementById('hud').classList.remove('hidden'); document.getElementById('result').classList.add('hidden');
    document.getElementById('h-tier').textContent = `admin · ${cfg.kind} · ${cfg.seed}`;
    game.load(cur, paletteFor(cfg.palette));
    out.textContent = `${JSON.stringify(cur.meta)}\nvalid ${cur.valid}  creep ${cur.creep.toFixed(4)}  ${(performance.now() - t0).toFixed(0)}ms`;
  }
  setInterval(() => {
    if (!game.level || !game.run) return; const w = game.level.world;
    let mu = 0; for (const r of w.rods) if (r.alive && !r.debris && !r.hidden) mu = Math.max(mu, r.utilS);
    top.firstChild.textContent = `Admin · max load ${(mu * 100).toFixed(0)}% · ${game.run.failed || 'ok'}`;
  }, 250);
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function btn(p, t, f) { const b = el('button', '', t); b.onclick = f; p.appendChild(b); return b; }
