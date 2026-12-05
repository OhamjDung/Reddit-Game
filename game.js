// Load Bearing — rendering, input, game flow.
(() => {
  'use strict';
  const LB = window.LB, P = window.planck;
  const MATS = LB.MATERIALS;
  const DT = LB.DT;
  const MAX_SUBSTEPS = 10;
  const BREAK_FRAMES = 6;        // substeps over 100% before a beam snaps
  const START_GRACE = 0.8;       // seconds without breaking at level start
  const SETTLE_MIN = 1.2, SETTLE_MAX = 3.0;
  const FAIL_DROP = 1.1;         // metres the weight may sink before it's a collapse

  const $ = (id) => document.getElementById(id);
  const canvas = $('c'), ctx = canvas.getContext('2d');
  const ui = {
    removed: $('removed'), best: $('best'), status: $('status'), levelName: $('levelName'),
    over: $('over'), finalScore: $('finalScore'), finalText: $('finalText'), toast: $('toast'),
  };

  let W = 0, H = 0, DPR = 1;
  let G = null;           // current game state
  let cam = { x: 0, y: 0, s: 40 };
  let pointer = { x: 0, y: 0, wx: 0, wy: 0, inside: false };

  // ---------- seeds ----------
  function todayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dailyNumber() {
    const start = Date.UTC(2026, 0, 1);
    const d = new Date();
    return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - start) / 86400000) + 1;
  }
  function bestKey(seed) { return 'lb-best-' + seed; }
  function getBest(seed) { const v = localStorage.getItem(bestKey(seed)); return v == null ? null : +v; }
  function setBest(seed, v) { localStorage.setItem(bestKey(seed), String(v)); }

  // ---------- game lifecycle ----------
  function start(seed, label) {
    const level = LB.generateLevel(seed);
    const sim = LB.buildWorld(level, level.weight.startX);
    G = {
      seed, label, level, sim,
      members: level.members.map((m, i) => ({ alive: true, stress: 0, raw: 0, over: 0, joint: sim.joints[i] })),
      phase: 'grace', phaseT: 0, time: 0,
      removed: 0, broken: 0,
      restY: level.weight.baseY,
      drag: null, hover: -1, selected: -1, hoverWeight: false,
      debris: [], sparks: [], shake: 0,
      bestAtStart: getBest(seed),
    };
    ui.levelName.textContent = label + ' · ' + level.name + ' · ' + level.members.length + ' beams';
    ui.over.classList.remove('show');
    const url = new URL(location.href);
    if (label.startsWith('Daily')) url.searchParams.delete('seed'); else url.searchParams.set('seed', seed);
    history.replaceState(null, '', url);
    fitCamera();
    updateHUD();
    setStatus('Settling…');
  }

  function startDaily() { const k = todayKey(); start(LB.hashStr('daily-' + k), 'Daily #' + dailyNumber()); }
  function startRandom() { const s = (Math.random() * 4294967295) >>> 0; start(s, 'Seed ' + s.toString(36).toUpperCase()); }
  function retry() { start(G.seed, G.label); }

  function setStatus(text, kind) {
    ui.status.textContent = text;
    ui.status.className = kind || '';
  }

  function updateHUD() {
    ui.removed.textContent = G.removed;
    const b = getBest(G.seed);
    ui.best.textContent = b == null ? '–' : b;
  }

  // ---------- physics tick ----------
  function substep() {
    const { sim, level } = G;
    const w = sim.weight;
    if (G.drag) LB.hoverWeight(sim, level, G.drag.targetX);
    else LB.easeWeight(sim);
    LB.step(sim);

    const canBreak = G.phase !== 'grace';
    for (let i = 0; i < G.members.length; i++) {
      const m = G.members[i];
      if (!m.alive) continue;
      const s = LB.jointForce(m.joint) / level.members[i].strength;
      m.raw = s;
      m.stress += (s - m.stress) * 0.06;
      if (canBreak && s > 1) {
        if (++m.over >= BREAK_FRAMES) snap(i, 'break');
      } else m.over = 0;
    }

    const wp = w.getPosition();
    if (G.phase !== 'over' && !G.drag && (wp.y < G.restY - FAIL_DROP || Math.abs(wp.x) > 40)) gameOver();
  }

  function snap(i, cause) {
    const m = G.members[i];
    if (!m.alive) return;
    const lm = G.level.members[i];
    const a = G.sim.bodies[lm.a].getPosition(), b = G.sim.bodies[lm.b].getPosition();
    G.sim.world.destroyJoint(m.joint);
    m.alive = false;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const hot = cause === 'break';
    // two halves fall away
    for (const [p, q] of [[a, { x: mx, y: my }], [{ x: mx, y: my }, b]]) {
      const cx = (p.x + q.x) / 2, cy = (p.y + q.y) / 2;
      G.debris.push({
        x: cx, y: cy, vx: (cx - mx) * 1.5 + (Math.random() - 0.5), vy: hot ? 2 + Math.random() * 2 : 0.5 + Math.random(),
        ang: Math.atan2(q.y - p.y, q.x - p.x), va: (Math.random() - 0.5) * 6,
        len: Math.hypot(q.x - p.x, q.y - p.y), mat: lm.mat, heat: hot ? 1 : Math.min(1, m.stress), life: 3,
      });
    }
    const n = hot ? 26 : 12;
    for (let k = 0; k < n; k++) {
      const ang = Math.random() * Math.PI * 2, sp = (hot ? 3 : 1.5) + Math.random() * 4;
      G.sparks.push({ x: mx, y: my, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp + 1, life: 0.4 + Math.random() * 0.5, hot });
    }
    G.shake = Math.min(1, G.shake + (hot ? 0.6 : 0.25));
    if (hot) G.broken++;
    if (G.selected === i) G.selected = -1;
  }

  function cut(i) {
    if (G.phase !== 'idle') return;
    G.drag = null;
    snap(i, 'cut');
    G.phase = 'settle';
    G.phaseT = 0;
    setStatus('Settling…', 'warn');
  }

  function gameOver() {
    G.phase = 'over';
    G.phaseT = 0;
    G.drag = null;
    setStatus('Collapse! ' + G.removed + ' removed', 'bad');
    const prev = getBest(G.seed);
    if (prev == null || G.removed > prev) setBest(G.seed, G.removed);
    updateHUD();
    G.shake = 1;
  }

  function showOverCard() {
    const total = G.level.members.length;
    ui.finalScore.textContent = G.removed;
    const b = getBest(G.seed);
    const isBest = G.bestAtStart == null || G.removed > G.bestAtStart;
    ui.finalText.textContent = 'of ' + total + ' beams removed' + (isBest && G.removed > 0 ? ' · new best!' : ' · best ' + b);
    ui.over.classList.add('show');
  }

  function shareText() {
    const total = G.level.members.length;
    const filled = Math.round((G.removed / total) * 10);
    const bar = '🟥'.repeat(filled) + '⬛'.repeat(10 - filled);
    return 'LOAD·BEARING — ' + G.label + '\n' + G.level.name + '\n' + bar + '\nRemoved ' + G.removed + '/' + total + ' beams before collapse';
  }

  function updatePhase(dt) {
    G.phaseT += dt;
    G.time += dt;
    if (G.phase === 'grace' && G.phaseT > START_GRACE) {
      G.phase = 'idle'; G.restY = G.sim.weight.getPosition().y;
      setStatus('Drag the weight. Tap a beam to cut it.');
    } else if (G.phase === 'place') {
      const v = G.sim.weight.getLinearVelocity();
      if ((G.phaseT > 0.6 && Math.hypot(v.x, v.y) < 0.05) || G.phaseT > 2.5) {
        G.phase = 'idle'; G.restY = G.sim.weight.getPosition().y;
        setStatus('Load moved. Tap a beam to cut it.');
      }
    } else if (G.phase === 'settle') {
      const v = G.sim.weight.getLinearVelocity();
      const calm = Math.hypot(v.x, v.y) < 0.05;
      if ((G.phaseT > SETTLE_MIN && calm) || G.phaseT > SETTLE_MAX) {
        G.phase = 'idle';
        G.removed++;
        updateHUD();
        setStatus('Holding! ' + G.removed + ' removed — keep going.');
      }
    } else if (G.phase === 'over' && G.phaseT > 1.4 && !ui.over.classList.contains('show')) {
      showOverCard();
    }
  }

  // ---------- camera ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    if (G) fitCamera();
  }

  function fitCamera() {
    const { level } = G;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of level.nodes) { minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x); minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y); }
    maxY = Math.max(maxY, level.capTop + 2.2);
    minX = Math.min(minX, level.rangeMin - level.weight.width / 2);
    maxX = Math.max(maxX, level.rangeMax + level.weight.width / 2);
    const padX = 1.6, padTop = 1.2, padBot = 1.4;
    const bw = maxX - minX + padX * 2, bh = maxY - minY + padTop + padBot;
    const topUI = 44; // status pill
    cam.s = Math.min(W / bw, (H - topUI) / bh);
    cam.x = (minX + maxX) / 2;
    cam.y = (minY - padBot + maxY + padTop) / 2;
    cam.oy = topUI / 2;
  }
  const sx = (x) => W / 2 + (x - cam.x) * cam.s;
  const sy = (y) => H / 2 + (cam.oy || 0) - (y - cam.y) * cam.s;
  const wx = (px) => (px - W / 2) / cam.s + cam.x;
  const wy = (py) => -(py - H / 2 - (cam.oy || 0)) / cam.s + cam.y;

  // ---------- colour ----------
  function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const MAT_RGB = MATS.map((m) => hex(m.color));
  const ORANGE = [255, 179, 71], RED = [255, 60, 40], WHITE = [255, 240, 220];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  function heatColor(mat, s) {
    let c = MAT_RGB[mat];
    // tint from the first 1% of load; sqrt ramp so light loads are visible
    if (s >= 0.01) c = mix(c, ORANGE, Math.max(0.15, Math.sqrt(Math.min(1, (s - 0.01) / 0.59))));
    c = mix(c, RED, smooth(0.6, 0.9, s));
    c = mix(c, WHITE, smooth(0.95, 1.15, s) * 0.6);
    return c;
  }

  // ---------- drawing ----------
  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0f1724'); g.addColorStop(1, '#070a10');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (!G) return;

    const sh = G.shake * 8;
    ctx.save();
    if (sh > 0.1) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);

    drawGrid();
    drawGround();
    drawMembers();
    drawNodes();
    drawWeight();
    drawDebris();
    drawSparks();
    ctx.restore();
    drawTooltip();
  }

  function drawGrid() {
    ctx.strokeStyle = 'rgba(120,150,200,0.06)'; ctx.lineWidth = 1;
    const x0 = Math.floor(wx(0)), x1 = Math.ceil(wx(W)), y0 = Math.floor(wy(H)), y1 = Math.ceil(wy(0));
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) { ctx.moveTo(sx(x), 0); ctx.lineTo(sx(x), H); }
    for (let y = y0; y <= y1; y++) { ctx.moveTo(0, sy(y)); ctx.lineTo(W, sy(y)); }
    ctx.stroke();
  }

  function drawGround() {
    for (const r of G.level.ground) {
      const x = sx(r.x), y = sy(r.y + r.h), w = r.w * cam.s, h = r.h * cam.s;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#2b3442'); g.addColorStop(1, '#141922');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#4a5668'; ctx.fillRect(x, y, w, Math.max(2, 0.06 * cam.s));
    }
    if (G.level.abyss) {
      const y = sy(-6);
      const g = ctx.createLinearGradient(0, y, 0, H);
      g.addColorStop(0, 'rgba(255,77,58,0)'); g.addColorStop(1, 'rgba(255,77,58,0.08)');
      ctx.fillStyle = g; ctx.fillRect(0, y, W, H - y);
    }
  }

  function drawBeam(ax, ay, bx, by, mat, s, highlight) {
    const width = Math.max(3, MATS[mat].width * cam.s);
    const c = heatColor(mat, s);
    ctx.lineCap = 'round';
    if (s >= 0.01) {
      const pulse = s > 0.85 ? 0.75 + 0.25 * Math.sin(G.time * 18) : 1;
      ctx.strokeStyle = rgb(RED, Math.min(0.55, 0.08 + Math.max(0, s - 0.45) * 0.9) * pulse);
      ctx.lineWidth = width + Math.max(0, s - 0.45) * 18 + 4;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = width + 2.5;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.strokeStyle = rgb(c);
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    // sheen
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = Math.max(1, width * 0.25);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    if (highlight) {
      ctx.strokeStyle = highlight; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -G.time * 30;
      const nx = -(by - ay), ny = bx - ax, L = Math.hypot(nx, ny) || 1, o = width / 2 + 5;
      for (const k of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(ax + (nx / L) * o * k, ay + (ny / L) * o * k);
        ctx.lineTo(bx + (nx / L) * o * k, by + (ny / L) * o * k);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
  }

  function drawMembers() {
    const { level, sim } = G;
    for (let i = 0; i < G.members.length; i++) {
      const m = G.members[i];
      if (!m.alive) continue;
      const lm = level.members[i];
      const a = sim.bodies[lm.a].getPosition(), b = sim.bodies[lm.b].getPosition();
      let hl = null;
      if (i === G.selected) hl = '#ffffff';
      else if (i === G.hover && G.phase === 'idle' && !G.drag) hl = 'rgba(255,255,255,0.7)';
      drawBeam(sx(a.x), sy(a.y), sx(b.x), sy(b.y), lm.mat, m.stress, hl);
    }
  }

  function drawNodes() {
    const { level, sim } = G;
    const r = Math.max(3, LB.NODE_R * cam.s * 0.8);
    for (let i = 0; i < level.nodes.length; i++) {
      const n = level.nodes[i], p = sim.bodies[i].getPosition();
      const x = sx(p.x), y = sy(p.y);
      if (n.cap) {
        const hw = level.capHalf * cam.s, t = (LB.CAP_TOP - LB.CAP_BOTTOM) * cam.s, top = sy(p.y + LB.CAP_TOP);
        ctx.fillStyle = '#3a4250'; ctx.fillRect(x - hw, top, hw * 2, t);
        ctx.fillStyle = '#5b6678'; ctx.fillRect(x - hw, top, hw * 2, Math.max(1.5, t * 0.25));
        ctx.fillStyle = '#ffd36b';
        ctx.fillRect(x - hw * 0.25, top + t * 0.45, hw * 0.5, Math.max(1, t * 0.12));
      }
      if (n.fixed) {
        ctx.fillStyle = '#596476';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - r * 2, y + r * 2.6); ctx.lineTo(x + r * 2, y + r * 2.6); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#d6dde6'; ctx.strokeStyle = '#1b2029'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1b2029';
      ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawWeight() {
    const w = G.sim.weight;
    const hl = (G.hoverWeight || G.drag) && G.phase === 'idle';
    for (let f = w.getFixtureList(); f; f = f.getNext()) {
      const verts = f.getShape().m_vertices;
      ctx.beginPath();
      verts.forEach((v, k) => { const p = w.getWorldPoint(v); k ? ctx.lineTo(sx(p.x), sy(p.y)) : ctx.moveTo(sx(p.x), sy(p.y)); });
      ctx.closePath();
      const c = w.getWorldCenter();
      const g = ctx.createLinearGradient(0, sy(c.y + 1), 0, sy(c.y - 0.5));
      g.addColorStop(0, '#8a93a3'); g.addColorStop(1, '#3d4451');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = hl ? '#ffd36b' : '#1b2029'; ctx.lineWidth = hl ? 2.5 : 2; ctx.stroke();
    }
    // hazard stripe + label
    const c = w.getWorldCenter();
    ctx.save();
    ctx.translate(sx(c.x), sy(c.y));
    ctx.rotate(-w.getAngle());
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.max(11, cam.s * 0.32)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText((G.level.weight.mass / 10).toFixed(1) + ' t', 0, 0);
    ctx.restore();
    // drag arrows
    if (hl && !G.drag) {
      const y = sy(c.y), x = sx(c.x), off = G.level.weight.width / 2 * cam.s + 14;
      ctx.fillStyle = 'rgba(255,211,107,0.9)';
      for (const k of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(x + k * (off + 10), y); ctx.lineTo(x + k * off, y - 7); ctx.lineTo(x + k * off, y + 7); ctx.closePath(); ctx.fill();
      }
    }
    if (G.drag) {
      const tx = Math.max(G.level.rangeMin, Math.min(G.level.rangeMax, G.drag.targetX));
      ctx.strokeStyle = 'rgba(255,211,107,0.5)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx(tx), sy(G.level.capTop)); ctx.lineTo(sx(tx), sy(G.level.capTop + 2.4)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,211,107,0.25)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sx(G.level.rangeMin), sy(G.level.capTop + 2.4)); ctx.lineTo(sx(G.level.rangeMax), sy(G.level.capTop + 2.4)); ctx.stroke();
    }
  }

  function drawDebris() {
    for (const d of G.debris) {
      const hx = Math.cos(d.ang) * d.len / 2, hy = Math.sin(d.ang) * d.len / 2;
      ctx.globalAlpha = Math.min(1, d.life);
      drawBeam(sx(d.x - hx), sy(d.y - hy), sx(d.x + hx), sy(d.y + hy), d.mat, d.heat, null);
      ctx.globalAlpha = 1;
    }
  }

  function drawSparks() {
    for (const s of G.sparks) {
      ctx.fillStyle = s.hot ? rgb(mix(WHITE, RED, 1 - s.life), Math.min(1, s.life * 2)) : `rgba(255,220,150,${Math.min(1, s.life * 2)})`;
      const r = s.hot ? 2.5 : 1.8;
      ctx.fillRect(sx(s.x) - r / 2, sy(s.y) - r / 2, r, r);
    }
  }

  function drawTooltip() {
    const i = G.selected >= 0 ? G.selected : G.hover;
    if (i < 0 || !G.members[i].alive || G.drag || G.phase === 'over') return;
    const lm = G.level.members[i], m = G.members[i], mat = MATS[lm.mat];
    const a = G.sim.bodies[lm.a].getPosition(), b = G.sim.bodies[lm.b].getPosition();
    const x = sx((a.x + b.x) / 2), y = sy((a.y + b.y) / 2);
    const load = Math.round(Math.max(0, m.stress) * 100);
    const text = `${mat.name}  ·  load ${load}%`;
    ctx.font = '600 12px system-ui, sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = tw + 20, bh = 38;
    let bx = x - bw / 2, by = y - bh - 16;
    bx = Math.max(6, Math.min(W - bw - 6, bx)); by = Math.max(50, by);
    ctx.fillStyle = 'rgba(13,17,23,0.92)'; ctx.strokeStyle = '#2a313c'; ctx.lineWidth = 1;
    roundRect(bx, by, bw, bh, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e6edf3'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(text, bx + 10, by + 6);
    // durability bar + load bar
    const barW = bw - 20;
    ctx.fillStyle = '#21262d'; ctx.fillRect(bx + 10, by + 24, barW, 6);
    ctx.fillStyle = rgb(heatColor(lm.mat, m.stress));
    if (m.stress >= 0.01) ctx.fillRect(bx + 10, by + 24, Math.max(2, barW * Math.min(1, m.stress)), 6);
    ctx.fillStyle = mat.color;
    ctx.fillRect(bx + 10 + barW * (lm.strength / G.level.maxStrength) - 1, by + 22, 2, 10);
    if (G.selected === i && G.phase === 'idle') {
      ctx.fillStyle = '#ffd36b'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('tap again to cut', bx + bw / 2, by + bh + 4);
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // ---------- effects update ----------
  function updateFx(dt) {
    G.shake = Math.max(0, G.shake - dt * 2.5);
    for (const d of G.debris) { d.vy -= 10 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.ang += d.va * dt; d.life -= dt * 0.6; d.heat *= 0.985; }
    G.debris = G.debris.filter((d) => d.life > 0);
    for (const s of G.sparks) { s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; }
    G.sparks = G.sparks.filter((s) => s.life > 0);
  }

  // ---------- input ----------
  function pickMember(px, py) {
    const { level, sim } = G;
    const tol = Math.max(10, 0.22 * cam.s);
    let best = -1, bestD = tol;
    for (let i = 0; i < G.members.length; i++) {
      if (!G.members[i].alive) continue;
      const lm = level.members[i];
      const a = sim.bodies[lm.a].getPosition(), b = sim.bodies[lm.b].getPosition();
      const ax = sx(a.x), ay = sy(a.y), bx = sx(b.x), by = sy(b.y);
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      let t = ((px - ax) * dx + (py - ay) * dy) / L2;
      t = Math.max(0.08, Math.min(0.92, t)); // ignore the ends so nodes don't steal clicks ambiguously
      const d = Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function overWeight(px, py) {
    const w = G.sim.weight, pt = new P.Vec2(wx(px), wy(py));
    for (let f = w.getFixtureList(); f; f = f.getNext()) if (f.testPoint(pt)) return true;
    const c = w.getWorldCenter();
    return Math.abs(pt.x - c.x) < G.level.weight.width / 2 + 0.15 && Math.abs(pt.y - c.y) < 0.8;
  }

  function localXY(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  canvas.addEventListener('pointerdown', (e) => {
    if (!G) return;
    const [px, py] = localXY(e);
    canvas.setPointerCapture(e.pointerId);
    if (G.phase !== 'idle') return;
    if (overWeight(px, py)) {
      G.drag = { targetX: G.sim.weight.getPosition().x, offset: wx(px) - G.sim.weight.getPosition().x };
      G.selected = -1;
      LB.liftWeight(G.sim);
      setStatus('Lifted � the structure is unloaded. Release to set it down.');
      return;
    }
    const i = pickMember(px, py);
    if (i < 0) { G.selected = -1; return; }
    if (e.pointerType === 'mouse' || G.selected === i) cut(i);
    else G.selected = i;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!G) return;
    const [px, py] = localXY(e);
    if (G.drag) { G.drag.targetX = wx(px) - G.drag.offset; return; }
    if (e.pointerType === 'mouse') {
      G.hoverWeight = G.phase === 'idle' && overWeight(px, py);
      G.hover = G.hoverWeight ? -1 : pickMember(px, py);
      canvas.style.cursor = G.hoverWeight ? 'grab' : G.hover >= 0 ? 'pointer' : 'default';
    }
  });
  // Release: set the weight down where you pointed; the structure takes the load again.
  const endDrag = () => {
    if (!G || !G.drag) return;
    LB.placeWeight(G.sim, G.level, G.drag.targetX);
    G.restY = G.sim.weight.getPosition().y;
    G.drag = null;
    G.phase = 'place';
    G.phaseT = 0;
    setStatus('Setting down�', 'warn');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', (e) => { if (G && e.pointerType === 'mouse') { G.hover = -1; G.hoverWeight = false; } });

  $('btnRetry').onclick = retry;
  $('btnRetry2').onclick = retry;
  $('btnDaily').onclick = startDaily;
  $('btnNew').onclick = startRandom;
  $('btnNew2').onclick = startRandom;
  $('btnShare').onclick = async () => {
    try { await navigator.clipboard.writeText(shareText()); } catch (_) { /* clipboard blocked; ignore */ }
    ui.toast.classList.add('show'); setTimeout(() => ui.toast.classList.remove('show'), 1200);
  };
  window.addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R') retry(); });
  window.addEventListener('resize', resize);

  // ---------- main loop ----------
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (G) {
      acc += dt;
      let n = 0;
      while (acc >= DT && n < MAX_SUBSTEPS) { substep(); acc -= DT; n++; }
      if (n === MAX_SUBSTEPS) acc = 0;
      updatePhase(dt);
      updateFx(dt);
    }
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  const qs = new URLSearchParams(location.search).get('seed');
  if (qs && /^\d+$/.test(qs)) start(+qs >>> 0, 'Seed ' + (+qs >>> 0).toString(36).toUpperCase());
  else startDaily();
  requestAnimationFrame(frame);
})();
