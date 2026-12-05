import { makeLevel } from '../src/core/level.js';
import { Run } from '../src/core/rules.js';
const L = makeLevel({ seed: +process.argv[2] || 2, kind: process.argv[3] || 'tree', tier: 'easy' });
const w = L.world; const run = new Run(L);
for (let i = 0; i < 60; i++) run.tick();
console.log('pre: failed', run.failed, 'boulder', w.boulder.y.toFixed(3), 'rest', L.restY.toFixed(3), 'lastContact', w.boulder.lastContactStep, 'step', w.step, 'maxU', Math.max(...w.rods.filter(r=>!r.hidden&&!r.debris).map(r=>r.utilS)).toFixed(2), 'creaking', w.rods.filter(r=>r.creak>0).length, 'KE', w.kinetic().toFixed(4));
const cands = w.branches.filter(b=>!b.removed).map(b=>({id:b.id,u:Math.max(...b.rods.map(ri=>w.rods[ri].utilS)),m:b.mass})).sort((a,b)=>a.u-b.u);
console.log('cands', cands.slice(0,5));
run.cut(cands[0].id);
for (let i = 0; i < 100; i++) { run.tick(); if (i%10==0) console.log(i, 'fail', run.failed, 'by', w.boulder.y.toFixed(3), 'contact', w.boulder.lastContactStep, w.step, 'maxU', Math.max(...w.rods.filter(r=>!r.hidden&&!r.debris&&r.alive).map(r=>r.utilS)).toFixed(2), 'snaps', w.events.filter(e=>e.type==='snap').length); }
