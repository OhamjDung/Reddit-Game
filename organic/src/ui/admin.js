// Development-only panel (?admin=1). Not shipped in the submission build (tools/build.mjs deletes it).
// Every setting has a plain name for what it does to the puzzle, a slider, a number box,
// and an ⓘ that explains it. Changing a setting rebuilds the puzzle (switchable).
import { TREE_DEFAULTS } from '../core/gen-tree.js';
import { MOLD_DEFAULTS } from '../core/gen-mold.js';
import { PHYS_DEFAULTS } from '../core/physics.js';
import { SCENES, SCENE_LABEL, SCENE_SIZES } from '../core/scenes.js';
import { RULES, TIER_PARAMS, makeLevel } from '../core/level.js';
import { runBot } from '../core/bot.js';
import { PALETTES, paletteFor } from '../render/palette.js';

// [plain name, what it does, slider min, slider max, step, display scale (value shown = setting ÷ scale)]
const STONE = ['Stone size', 'The stone’s radius (half its width). Its weight is set separately, under Strength & material.', 0.6, 2, 0.01];
const SIZE_KNOBS = {
  mound: {
    width: ['Mound width', 'How wide the mound’s base is on the ground. For scale, the stone is about 2.3 across.', 5, 13, 0.1],
    height: ['Mound height', 'How tall the mound is under the stone.', 5, 13, 0.1],
  },
  tower: {
    width: ['Tower width', 'How wide the tower is at the bottom. It narrows a little toward the top.', 3, 7, 0.1],
    height: ['Tower height', 'How tall the tower is under the stone.', 8, 16, 0.1],
  },
  bridge: {
    gap: ['Chasm width', 'How far apart the two cliff edges are. The web has to span this gap.', 5, 12, 0.1],
    depth: ['Bridge depth', 'How far below the cliff tops the web may hang at the middle of the chasm. Deeper leaves room for an arch or a truss under the stone.', 2, 6.5, 0.1],
  },
  ledge: {
    reach: ['Reach', 'How far out from the wall the stone sits. Longer means a longer overhang to hold up.', 3, 8, 0.1],
    lift: ['Height', 'How high up the wall the stone sits.', 3, 8, 0.1],
  },
  cradle: {
    spread: ['Beam span', 'How far either side of the stone the web may grip the beam overhead.', 2.5, 6, 0.1],
    hang: ['Drop', 'How far below the beam the stone hangs.', 3, 7, 0.1],
  },
};
const MOLD_KNOBS = {
  spacing: ['Spacing', 'Distance between joints in the starting web, before the mold thins it out. Smaller gives more, shorter branches; larger gives fewer, longer ones.', 0.45, 1.2, 0.01],
  reach: ['Link reach', 'How far apart two joints can be and still get a strand between them in the starting web, as a multiple of Spacing. Higher adds more diagonal strands to choose from.', 1.3, 2.6, 0.05],
  mu: ['Trunk focus', 'How strongly the mold gathers its flow into a few thick trunks. Each round a strand grows by the flow through it raised to this power. Above 1, the busiest strands win and the rest die off, leaving a few trunks. Below 1, flow stays spread out, leaving many strands and more loops. (The exponent μ in Tero’s slime-mold model.) Each scene adds a small fixed offset so all five end up with similar branch counts.', 0.6, 1.4, 0.01],
  iters: ['Growth rounds', 'How many rounds the mold gets to adapt before it is frozen. More rounds give a more settled network with fewer leftover thin strands.', 20, 400, 10],
  dt: ['Growth speed', 'How far each strand moves toward its new thickness per round. Higher settles in fewer rounds but can overshoot.', 0.05, 1, 0.01],
  prune: ['Trim', 'After growing, strands carrying less than this fraction of the busiest strand’s flow are removed. Higher gives a sparser web with fewer branches.', 0, 0.05, 0.0005],
  sources: ['Seat points', 'How many points under the stone its weight enters the web through. More spreads the stone across more strands at the top.', 1, 12, 1],
  tMin: ['Thinnest strand', 'Thickness of the least-used strands that survive the trim.', 0.03, 0.2, 0.005],
  tMax: ['Thickest strand', 'Thickness of the busiest strand.', 0.15, 0.7, 0.01],
  idleCut: ['Idle trim', 'After the stone has settled, branches carrying less than this fraction of the busiest branch’s load are removed and the web settles again (up to 3 times). Without it, a large part of the web carries almost nothing, so many taps change nothing. Higher leaves fewer, busier branches, so more taps matter but the puzzle is harder. Branches touching the stone’s seat are never removed. 0 turns it off.', 0, 0.4, 0.01],
  thickCurve: ['Thickness contrast', 'How strongly the flow a strand carried turns into thickness. Low: most strands come out nearly as thick as the trunk. At 1, thickness is in direct proportion to flow, so side strands come out very thin.', 0.05, 1, 0.01],
};
const TREE_KNOBS = {
  width: ['Crown width', 'How wide the tree’s crown may grow.', 5, 13, 0.1],
  height: ['Tree height', 'How tall the tree grows under the stone.', 5, 13, 0.1],
  roots: ['Trunks', 'How many trunks start from the ground.', 1, 5, 1],
  attractors: ['Leaf targets', 'How many points the branches grow toward. More gives a bushier crown with more branches. (Space colonization.)', 50, 600, 10],
  influence: ['Target reach', 'How far a growing tip can sense a target. Higher lets branches reach across gaps.', 0.6, 4, 0.05],
  kill: ['Target reached at', 'How close a tip must get before a target counts as reached and disappears.', 0.2, 1.5, 0.05],
  step: ['Growth step', 'How far a tip grows each round. Smaller gives finer, more curved branches.', 0.15, 0.8, 0.01],
  maxIter: ['Growth rounds', 'The most rounds the tree may grow.', 30, 400, 10],
  fuseDist: ['Fusing distance', 'A new tip this close to an unrelated branch grafts onto it, making a loop.', 0.2, 2, 0.05],
  maxFuse: ['Max fusions', 'The most grafts allowed. More loops let load move sideways when a branch breaks.', 0, 40, 1],
  propRoots: ['Prop roots', 'How many mid-height branches send a root straight down to the ground, like a banyan.', 0, 6, 1],
  leafT: ['Twig thickness', 'Thickness of the outermost twigs.', 0.03, 0.2, 0.005],
  pipeExp: ['Thickness rule', 'How branch thickness adds up toward the trunk: parent area = sum of child areas, with this exponent (the pipe model). Lower makes the trunk much thicker than the twigs.', 1.5, 3.5, 0.05],
  tScale: ['Thickness scale', 'Multiplies every branch’s growth thickness.', 0.3, 2.5, 0.05],
  nestReach: ['Nest reach', 'How far out from the stone the tips that weave into its nest may be.', 0.2, 2, 0.05],
  nestLink: ['Nest link length', 'The longest strand allowed when weaving the nest under the stone.', 0.5, 2.5, 0.05],
  flowMu: ['Load sharing', 'How the limbs on the stone’s load path thicken. Low shares load over many paths; above 1 concentrates it into a few limbs. (Same idea as the slime mold’s Trunk focus.)', 0.2, 1.5, 0.05],
  loadTMin: ['Thinnest load limb', 'Thickness given to the least-loaded limb on the load path.', 0.03, 0.3, 0.005],
  loadTMax: ['Thickest load limb', 'Thickness given to the limb that carries the most of the stone.', 0.15, 0.9, 0.01],
  growthKeep: ['Keep growth thickness', 'How much of its growth thickness a limb keeps when its load-based thickness would be smaller.', 0, 1, 0.01],
  minFlow: ['Drop idle limbs below', 'Limbs carrying less than this fraction of the busiest limb’s load are removed.', 0, 0.2, 0.005],
};
const STRENGTH_KNOBS = {
  tStrength: ['T strength', 'Tensile strength, as a safety margin. Each puzzle sets the material’s strength so its busiest strand starts at 1 ÷ this of the load that would snap it: at 2, the busiest strand starts at half its breaking load. Lower means things snap sooner, so the puzzle is harder. (Stored as startUtil = 1 ÷ T strength.)', 1.1, 4, 0.01],
  E: ['Elasticity', 'How hard the strands resist being stretched or squashed (Young’s modulus, E), in millions. Higher is stiffer: the web gives less and the stone sits higher. It does not change when things break; T strength does.', 0.5, 20, 0.1, 1e6],
  bendE: ['Bend stiffness', 'How hard strands resist bending, in millions. It scales with thickness cubed, so thick trunks are far stiffer than thin strands. Lower is bendier: the web flexes and passes load to its neighbours before anything snaps.', 0.2, 10, 0.1, 1e6],
  boulderMassRatio: ['Stone weight', 'How heavy the stone is compared with the whole web. 1 = as heavy as the web.', 0.2, 4, 0.05],
  density: ['Strand weight', 'How heavy the strands are for their length and thickness. It sets how much the web’s own weight loads it.', 0.2, 3, 0.05],
  g: ['Gravity', 'How strongly everything is pulled down.', 2, 20, 0.1],
  friction: ['Grip', 'Friction between the stone and the strands. Low lets the stone slide off sloping strands.', 0, 3, 0.05],
  damping: ['Damping', 'How quickly wobbling dies down. Higher feels calmer and slower.', 0, 6, 0.05],
};
const BREAK_KNOBS = {
  creakTime: ['Creak time', 'How long, in seconds, a strand can stay overloaded (creaking) before it snaps.', 0, 2, 0.05],
  creakSoften: ['Creak softening', 'How much softer a creaking strand gets, so load starts moving off it before it snaps.', 0, 5, 0.1],
  utilSmooth: ['Load smoothing', 'How quickly the shown and used load follows the real load each frame. Low is smoother but slower to react.', 0.02, 1, 0.01],
  failDrop: ['Sink allowed', 'How far the stone may sink, as a fraction of the structure’s height, before the run counts as fallen. Never less than 0.7 of the stone’s radius.', 0.02, 0.5, 0.01],
  failNoContact: ['Free fall allowed', 'How long, in seconds, the stone may touch nothing before the run counts as fallen.', 0.1, 2, 0.05],
  debrisLife: ['Debris time', 'How long, in seconds, broken pieces stay before fading out.', 0.5, 8, 0.1],
};
const ADVANCED_KNOBS = {
  substeps: ['Physics accuracy', 'How many small physics steps per frame. More is stiffer and more accurate but slower. Changing it changes every puzzle’s par.', 8, 96, 4],
  dt: ['Frame length', 'Simulated seconds per frame, in thousandths (16.7 = 1/60 s). Changing it changes every puzzle’s par.', 8, 34, 0.1, 1e-3],
};

const css = `
#adm{position:fixed;right:8px;top:60px;z-index:20;width:300px;max-height:calc(100dvh - 76px);overflow:auto;background:rgba(255,255,255,.96);border:1px solid rgba(0,0,0,.15);border-radius:10px;font:12px/1.3 system-ui;color:#222;box-shadow:0 8px 30px rgba(0,0,0,.12)}
#adm.min{width:auto} #adm.min>*:not(.top){display:none}
#adm .top{display:flex;justify-content:space-between;align-items:center;padding:6px 8px;font-weight:600;border-bottom:1px solid #eee;cursor:pointer;position:sticky;top:0;background:#fff;z-index:1}
#adm details{border-bottom:1px solid #eee}#adm summary{padding:6px 8px;cursor:pointer;font-weight:600}
#adm .row{display:grid;grid-template-columns:1fr 130px;gap:4px;padding:2px 8px;align-items:center}
#adm .check{display:flex;gap:6px;align-items:center;padding:4px 8px}#adm .check input{width:auto}
#adm .knob{padding:4px 8px 5px}
#adm .knob .hd{display:flex;align-items:center;gap:4px}
#adm .knob .hd b{font-weight:500}
#adm .knob .i{width:18px;height:18px;padding:0;border-radius:50%;border:1px solid #bbb;background:#fff;font:italic 600 11px/1 Georgia,serif;color:#555;cursor:pointer}
#adm .knob .i[aria-expanded=true]{background:#222;color:#fff;border-color:#222}
#adm .knob .ctl{display:grid;grid-template-columns:1fr 64px;gap:6px;align-items:center;margin-top:2px}
#adm .knob input[type=range]{width:100%;margin:0}
#adm .knob .help{margin:4px 0 2px;padding:6px 8px;background:#f4f3ef;border-radius:6px;color:#444;line-height:1.4}
#adm .note{padding:2px 8px 6px;color:#666;line-height:1.4}
#adm input,#adm select{width:100%;font:12px system-ui;padding:2px 4px;box-sizing:border-box}
#adm .btns{display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px}#adm button{font:12px system-ui;padding:4px 8px}
#adm pre{margin:0;padding:6px 8px;white-space:pre-wrap;font:11px/1.35 ui-monospace,monospace;color:#444}`;
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
const btn = (p, t, f) => { const b = el('button', '', t); b.onclick = f; p.appendChild(b); return b; };
const roundTo = (v, step) => { const d = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)); return +(+v).toFixed(d + 1); };

// One setting: plain name, ⓘ (shows what it does), slider and number box kept in step. onSet runs after a change.
function knob(parent, obj, key, [label, help, min, max, step, scale = 1], onSet) {
  const w = el('div', 'knob'); const hd = el('div', 'hd'); hd.appendChild(el('b', '', label));
  const info = el('button', 'i', 'i'); info.type = 'button'; info.setAttribute('aria-expanded', 'false'); info.setAttribute('aria-label', `What “${label}” does`);
  hd.appendChild(info); w.appendChild(hd);
  const ctl = el('div', 'ctl');
  const range = el('input'); range.type = 'range'; range.min = min; range.max = max; range.step = step;
  const box = el('input'); box.type = 'number'; box.step = step;
  const show = () => { const v = roundTo(obj[key] / scale, step); range.value = v; box.value = v; };
  show();
  range.oninput = () => { obj[key] = +range.value * scale; box.value = range.value; };
  range.onchange = () => onSet?.();
  box.onchange = () => { obj[key] = +box.value * scale; range.value = box.value; onSet?.(); };
  ctl.appendChild(range); ctl.appendChild(box); w.appendChild(ctl);
  const hp = el('div', 'help', `${help} (setting: ${key})`); hp.hidden = true; w.appendChild(hp);
  info.onclick = () => { hp.hidden = !hp.hidden; info.setAttribute('aria-expanded', String(!hp.hidden)); };
  parent.appendChild(w);
  return { show };
}

export function mountAdmin({ game, state, startPlay, applyPalette }) {
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'adm'; document.body.appendChild(box);
  const url = new URL(location.href);
  const preset = (tier) => ({ tree: { ...TREE_DEFAULTS, ...TIER_PARAMS[tier].tree }, mold: { ...MOLD_DEFAULTS, ...TIER_PARAMS[tier].mold }, tStrength: 1 / TIER_PARAMS[tier].startUtil });
  const cfg = {
    kind: url.searchParams.get('kind') || state.daily.generator, scene: url.searchParams.get('scene') || state.daily.tiers.find((t) => t.tier === 'medium').scene, tier: 'medium', seed: 1,
    palette: state.daily.paletteIndex % PALETTES.length, auto: true,
    ...preset('medium'), size: Object.fromEntries(SCENES.map((s) => [s, { ...SCENE_SIZES[s] }])),
    phys: { ...PHYS_DEFAULTS }, rules: { ...RULES },
  };
  // the strength and breaking knobs read and write one flat object, then get split back out
  const flat = { tStrength: cfg.tStrength, ...cfg.phys, ...cfg.rules };
  const top = el('div', 'top', 'Dev panel ▾'); top.onclick = () => box.classList.toggle('min'); box.appendChild(top);
  const sec = (title, open, before) => { const d = el('details'); if (open) d.open = true; d.appendChild(el('summary', '', title)); before ? box.insertBefore(d, before) : box.appendChild(d); return d; };
  const sel = (parent, label, opts, get, set) => {
    const r = el('div', 'row'); r.appendChild(el('label', '', label)); const s = el('select');
    opts.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.appendChild(o); });
    s.value = get(); s.onchange = () => set(s.value); r.appendChild(s); parent.appendChild(r); return s;
  };
  const changed = () => { if (cfg.auto) load(); };

  // Day: step through days. Reloads the page on that day with the dev panel still open.
  const dsec = sec('Day', false); const drow = el('div', 'btns'); dsec.appendChild(drow);
  const goDay = (di, more = {}) => { const u = new URL(location.href); u.hash = ''; u.searchParams.set('admin', '1'); u.searchParams.set('day', di); for (const [k, v] of Object.entries(more)) v == null ? u.searchParams.delete(k) : u.searchParams.set(k, v); location.href = u.href; };
  const curDay = state.daily.dayIndex;
  const todayDay = Math.round((Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - Date.UTC(2026, 0, 1)) / 86400000);
  btn(drow, '◀', () => goDay(curDay - 1));
  drow.appendChild(el('span', '', new Date(Date.UTC(2026, 0, 1) + curDay * 86400000).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) + (curDay === todayDay ? ' (today)' : '')));
  btn(drow, '▶', () => goDay(curDay + 1));
  btn(drow, 'Today', () => goDay(todayDay));
  sel(dsec, 'Structure', [['', 'as scheduled (slime mold)'], ['tree', 'fusing tree'], ['mold', 'slime mold']], () => url.searchParams.get('kind') || '', (v) => goDay(curDay, { kind: v || null }));
  sel(dsec, 'Scene', [['', `as scheduled (${state.daily.tiers.map((t) => SCENE_LABEL[t.scene]).join(', ')})`], ...SCENES.map((s) => [s, SCENE_LABEL[s]])], () => url.searchParams.get('scene') || '', (v) => goDay(curDay, { scene: v || null }));
  dsec.appendChild(el('div', 'note', 'These reload the page and play the daily puzzles that way. The table’s par is ignored when you override them.'));

  // Puzzle
  const g = sec('Puzzle', true);
  sel(g, 'Structure', [['mold', 'slime mold'], ['tree', 'fusing tree']], () => cfg.kind, (v) => { cfg.kind = v; rebuildKnobs(); changed(); });
  sel(g, 'Scene', SCENES.map((s) => [s, SCENE_LABEL[s]]), () => cfg.scene, (v) => { cfg.scene = v; rebuildKnobs(); changed(); });
  sel(g, 'Difficulty preset', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], () => cfg.tier, (v) => { cfg.tier = v; const p = preset(v); Object.assign(cfg.tree, p.tree); Object.assign(cfg.mold, p.mold); flat.tStrength = p.tStrength; rebuildKnobs(); changed(); });
  const seedRow = el('div', 'row'); seedRow.appendChild(el('label', '', 'Puzzle number (seed)'));
  const seedWrap = el('div'); seedWrap.style.cssText = 'display:grid;grid-template-columns:1fr 34px;gap:4px';
  const seedIn = el('input'); seedIn.type = 'number'; seedIn.value = cfg.seed; seedIn.onchange = () => { cfg.seed = +seedIn.value >>> 0; changed(); };
  seedWrap.appendChild(seedIn); btn(seedWrap, '🎲', () => { cfg.seed = Math.floor(Math.random() * 1e6); seedIn.value = cfg.seed; load(); });
  seedRow.appendChild(seedWrap); g.appendChild(seedRow);
  sel(g, 'Palette', PALETTES.map((p, i) => [i, p.name]), () => cfg.palette, (v) => { cfg.palette = +v; applyPalette(paletteFor(+v)); game.pal = paletteFor(+v); });
  const auto = el('label', 'check'); const autoIn = el('input'); autoIn.type = 'checkbox'; autoIn.checked = true; autoIn.onchange = () => { cfg.auto = autoIn.checked; };
  auto.appendChild(autoIn); auto.appendChild(document.createTextNode('Rebuild when a setting changes')); g.appendChild(auto);
  const btns = el('div', 'btns'); g.appendChild(btns);
  btn(btns, 'Build', () => load());
  btn(btns, 'Restart', () => restart());
  btn(btns, 'Back to daily', () => { startPlay(state.tier); });

  // Tools
  const tools = sec('Tools', true); const tb = el('div', 'btns'); tools.appendChild(tb);
  const drag = btn(tb, 'Move stone: off', () => { game.admin.dragBoulder = !game.admin.dragBoulder; drag.textContent = `Move stone: ${game.admin.dragBoulder ? 'on' : 'off'}`; });
  btn(tb, 'Run bot (par)', () => { if (!cur) return; const L = makeLevel(levelArgs()); out.textContent = 'running bot…'; setTimeout(() => { const t0 = performance.now(); const r = runBot(L); botCuts = r.cuts; state.pars.dev = r.par; out.textContent = `${readout()}\npar ${(r.par * 100).toFixed(1)}%  bot cuts ${r.cuts.length}  ${(performance.now() - t0).toFixed(0)} ms`; }, 30); });
  btn(tb, 'Replay bot', () => { if (!cur || !botCuts) return; restart(); const base = cur.world.step; const cuts = botCuts.slice(); const t = setInterval(() => { while (cuts.length && cuts[0][0] <= cur.world.step - base + 60) { const c = cuts.shift(); game.run.cut(c[1]); } if (!cuts.length || game.run.failed) clearInterval(t); }, 16); });
  btn(tb, 'Pause', () => { game.paused = !game.paused; });
  tools.appendChild(el('div', 'note', 'Glow: how bright and wide = how much of the stone’s weight goes through that branch. Colour = how close it is to breaking, orange (plenty of room) to red (about to snap).'));
  const out = el('pre', '', ''); tools.appendChild(out);

  // setting sections, rebuilt when the structure or scene changes
  let knobSecs = [];
  function rebuildKnobs() {
    const open = new Set(knobSecs.filter((s) => s.open).map((s) => s.firstChild.textContent));
    knobSecs.forEach((s) => s.remove()); knobSecs = [];
    const mk = (title, defOpen) => { const s = sec(title, open.size ? open.has(title) : defOpen, tools); knobSecs.push(s); return s; };
    const gen = cfg.kind === 'tree' ? cfg.tree : cfg.mold;
    const a = mk('Scene size', true);
    if (cfg.kind === 'tree') a.appendChild(el('div', 'note', 'The tree always grows on flat ground; its size is under Tree growth.'));
    else for (const [k, spec] of Object.entries(SIZE_KNOBS[cfg.scene])) knob(a, cfg.size[cfg.scene], k, spec, changed);
    knob(a, gen, 'boulderR', STONE, changed);
    const b = mk(cfg.kind === 'tree' ? 'Tree growth' : 'Slime-mold growth', true);
    for (const [k, spec] of Object.entries(cfg.kind === 'tree' ? TREE_KNOBS : MOLD_KNOBS)) knob(b, gen, k, spec, changed);
    const c = mk('Strength & material', true); for (const [k, spec] of Object.entries(STRENGTH_KNOBS)) knob(c, flat, k, spec, changed);
    const d = mk('Breaking', false); for (const [k, spec] of Object.entries(BREAK_KNOBS)) knob(d, flat, k, spec, changed);
    const e = mk('Advanced', false); for (const [k, spec] of Object.entries(ADVANCED_KNOBS)) knob(e, flat, k, spec, changed);
  }
  rebuildKnobs();

  let cur = null, curSnap = null, botCuts = null, buildMs = 0;
  const levelArgs = () => {
    for (const k of Object.keys(cfg.phys)) cfg.phys[k] = flat[k];
    for (const k of Object.keys(cfg.rules)) cfg.rules[k] = flat[k];
    const gen = cfg.kind === 'tree' ? { ...cfg.tree } : { ...cfg.mold, scene: cfg.scene, size: cfg.size[cfg.scene] };
    return { seed: cfg.seed, kind: cfg.kind, scene: cfg.scene, tier: cfg.tier, startUtil: 1 / flat.tStrength, genParams: gen, physParams: { ...cfg.phys } };
  };
  const label = () => `${cfg.kind === 'tree' ? 'tree' : SCENE_LABEL[cfg.scene]} · ${cfg.tier} · #${cfg.seed}`;
  const readout = () => cur ? `${cur.meta.branches} branches · ${cur.meta.nodes} joints · ${cur.meta.rods} rods\nsettled properly: ${cur.valid ? 'yes' : 'NO'} (creep ${cur.creep.toFixed(3)}, sank ${cur.sink.toFixed(2)})\nbuilt in ${buildMs.toFixed(0)} ms` : '';
  function restart() {
    if (!cur) return;
    cur.world.restore(curSnap); cur.restY = curRestY; cur.world.restY = curRestY;
    state.mode = 'dev'; state.inPractice = false;
    for (const id of ['start', 'result']) document.getElementById(id).classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('h-tier').textContent = `dev · ${label()}`;
    game.load(cur, paletteFor(cfg.palette));
  }
  let curRestY = 0;
  function load() {
    const args = levelArgs(); // also copies the panel's physics and rule values into cfg.phys / cfg.rules
    Object.assign(RULES, cfg.rules);
    const t0 = performance.now(); cur = makeLevel(args); buildMs = performance.now() - t0;
    curSnap = cur.world.snapshot(); curRestY = cur.restY; botCuts = null;
    state.dev = { label: label(), restart, best: null }; delete state.pars.dev;
    restart();
    out.textContent = readout();
  }
  setInterval(() => {
    if (!game.level || !game.run) return; const w = game.level.world;
    let mu = 0; for (const r of w.rods) if (r.alive && !r.debris && !r.hidden) mu = Math.max(mu, r.utilS);
    top.firstChild.textContent = `Dev panel · busiest strand at ${(mu * 100).toFixed(0)}% of breaking · ${game.run.failed ? `fell (${game.run.failed})` : 'holding'}`;
  }, 250);
}
