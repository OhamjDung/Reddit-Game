import { makeDailyLevel } from '../src/core/level.js';
import { Run } from '../src/core/rules.js';
const L = makeDailyLevel({ dayIndex: 340, kind: 'tree', tier: 'easy' }); const w = L.world; const run = new Run(L);
for (let i = 0; i < 96; i++) run.tick();
const br = w.branches[58];
console.log('branch', br.ends, br.rods.map(ri => { const r = w.rods[ri]; return `${r.a}-${r.b} t${r.t.toFixed(2)} L${r.L.toFixed(2)}`; }));
for (const e of br.ends) { const q = w.parts[e]; console.log('end', e, 'anchor', q.anchor, 'm', q.m.toFixed(3), 'deg', w.rods.filter(r=>r.alive&&(r.a===e||r.b===e)).length, 'angles', w.angles.filter(c=>c.alive&&c.j===e).length); }
run.cut(58);
for (const e of br.ends) { const q = w.parts[e]; console.log('after end', e, 'm', q.m.toFixed(4), 'w', q.w.toFixed(1), 'deg', w.rods.filter(r=>r.alive&&(r.a===e||r.b===e)).length, 'angles', w.angles.filter(c=>c.alive&&c.j===e).map(c=>`${c.ra}/${c.rb}`)); }
let mx = 0, who = -1;
for (let i = 0; i < 5; i++) { run.tick(); w.parts.forEach((q, k) => { const v = Math.hypot(q.vx, q.vy); if (v > mx) { mx = v; who = k; } }); console.log('tick', i, 'max v', mx.toFixed(2), 'particle', who, 'm', w.parts[who].m.toFixed(4)); }
for (let i = 5; i < 96; i++) { run.tick(); const ke = w.kinetic(); const ev = w.events.map(e=>e.type+(e.rod!==undefined?':'+e.rod:'')); w.events=[]; if (ke > 0.05 || ev.length) { console.log('tick', i, 'KE', ke.toFixed(3), ev.join(' '), 'by', w.boulder.y.toFixed(2)); if (ke > 1) break; } }
const r = w.rods[w.rods.findIndex(r=>r.creak>0||r.utilS>1)]; if (r) console.log('hot rod', r.id, r.a, r.b, 'branch', r.branch, 'debris', r.debris, 'util', r.utilS.toFixed(2), 'axial', r.axial.toFixed(2), 'mA', r.mA.toFixed(2), 'mB', r.mB.toFixed(2));
let best = null; w.parts.forEach((q, k) => { if (q.w && !q.debris) { const v = Math.hypot(q.vx, q.vy); if (!best || v > best.v) best = { k, v, y: q.y, m: q.m, anchor: q.anchor, hidden: q.hidden }; } });
console.log('fastest non-debris', best, 'boulder v', Math.hypot(w.boulder.vx, w.boulder.vy).toFixed(3));
const rods = w.rods.filter(r => r.alive && (r.a === best.k || r.b === best.k)); console.log(rods.map(r => ({ id: r.id, a: r.a, b: r.b, br: r.branch, debris: r.debris, hidden: r.hidden })));
