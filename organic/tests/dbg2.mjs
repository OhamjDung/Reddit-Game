import { makeDailyLevel } from '../src/core/level.js';
import { Run } from '../src/core/rules.js';
const L = makeDailyLevel({ dayIndex: 340, kind: 'tree', tier: 'easy' }); const w = L.world; const run = new Run(L);
for (let i = 0; i < 96; i++) run.tick();
console.log('start fail', run.failed, 'KE', w.kinetic().toFixed(4), 'creak', w.anyCreaking(), 'maxU', Math.max(...w.rods.filter(r=>!r.hidden&&!r.debris&&r.alive).map(r=>r.utilS)).toFixed(2), 'safe', run.safe);
for (let n = 0; n < 6; n++) {
  const c = w.branches.filter(b=>!b.removed).map(b=>({id:b.id,u:Math.max(...b.rods.map(ri=>w.rods[ri].utilS)),m:b.mass})).sort((a,b)=>a.u-b.u)[0];
  const y0 = w.boulder.y; run.cut(c.id);
  let ev = [];
  for (let i = 0; i < 96 && !run.failed; i++) { run.tick(); ev.push(...w.events.filter(e=>e.type!=='bank').map(e=>e.type)); w.events = []; }
  console.log('cut', c.id, 'u', c.u.toFixed(4), 'm', c.m.toFixed(3), '-> fail', run.failed, 'dy', (w.boulder.y - y0).toFixed(3), 'KE', w.kinetic().toFixed(4), 'events', [...new Set(ev)].join(','), 'maxU', Math.max(...w.rods.filter(r=>!r.hidden&&!r.debris&&r.alive).map(r=>r.utilS)).toFixed(2), 'safe', run.safe.toFixed(3));
  if (run.failed) break;
}
