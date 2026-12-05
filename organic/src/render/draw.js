// Canvas drawing for the structure, boulder and ground. Flat, two-tone, no outlines.
import { treeRamp, shade, tint, rgba, mix } from './palette.js';
import { makeRng } from '../core/rng.js';

export function fitView(bounds, w, h, { padX = 24, padTop = 70, padBottom = 40, groundBand = 0.12 } = {}) {
  const bw = bounds.x1 - bounds.x0, bh = bounds.y1 - bounds.y0;
  const availH = h - padTop - padBottom - h * groundBand;
  const s = Math.min((w - padX * 2) / bw, availH / bh);
  const groundY = h - padBottom - h * groundBand + (availH - bh * s) * 0; // ground line in screen px
  const cx = (bounds.x0 + bounds.x1) / 2;
  return { s, ox: w / 2 - cx * s, oy: padTop + bh * s + (availH - bh * s) / 2 + bounds.y0 * s, w, h };
}
export const toScreen = (v, x, y) => [v.ox + x * v.s, v.oy - y * v.s];
export const toWorld = (v, sx, sy) => [(sx - v.ox) / v.s, (v.oy - sy) / v.s];

export function makeBoulderShape(seed) {
  const rng = makeRng(seed ^ 0x5bd1e995);
  const n = 9; const pts = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rng.range(-0.15, 0.15); const r = 1 + rng.range(-0.09, 0.07); pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const spots = Array.from({ length: 4 }, () => ({ a: rng.range(0, 6.28), d: rng.range(0.2, 0.65), r: rng.range(0.05, 0.11) }));
  return { pts, spots };
}

function blobPath(ctx, pts, cx, cy, R, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = pts.map(([x, y]) => [cx + (x * c - y * s) * R, cy + (x * s + y * c) * R]);
  ctx.beginPath();
  const n = P.length;
  const mid = (i) => [(P[i][0] + P[(i + 1) % n][0]) / 2, (P[i][1] + P[(i + 1) % n][1]) / 2];
  let m = mid(n - 1); ctx.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) { const q = mid(i); ctx.quadraticCurveTo(P[i][0], P[i][1], q[0], q[1]); }
  ctx.closePath();
}

export function drawGround(ctx, v, pal) {
  const [, gy] = toScreen(v, 0, 0);
  ctx.fillStyle = pal.ground; ctx.fillRect(0, gy, v.w, v.h - gy);
  ctx.fillStyle = shade(pal.ground, 0.08); ctx.fillRect(0, gy, v.w, Math.max(2, v.s * 0.06));
}

export function drawBoulder(ctx, v, pal, B, shape, alpha = 1) {
  const [cx, cy] = toScreen(v, B.x, B.y); const R = B.r * v.s;
  ctx.save(); ctx.globalAlpha = alpha;
  // soft contact shadow is the only shadow in the scene
  ctx.fillStyle = 'rgba(28,27,25,0.10)';
  ctx.beginPath(); ctx.ellipse(cx + R * 0.08, cy + R * 0.92, R * 0.75, R * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  // flat two-tone: whole blob in the shade colour, lit part offset up-left on top
  blobPath(ctx, shape.pts, cx, cy, R, -B.rot); ctx.fillStyle = shade(pal.boulder, 0.2); ctx.fill();
  // re-fill the lit part
  ctx.save(); blobPath(ctx, shape.pts, cx, cy, R, -B.rot); ctx.clip();
  blobPath(ctx, shape.pts, cx - R * 0.16, cy - R * 0.18, R * 0.98, -B.rot); ctx.fillStyle = pal.boulder; ctx.fill();
  ctx.fillStyle = shade(pal.boulder, 0.28);
  const c = Math.cos(-B.rot), s = Math.sin(-B.rot);
  for (const sp of shape.spots) { const x = Math.cos(sp.a) * sp.d, y = Math.sin(sp.a) * sp.d; ctx.beginPath(); ctx.arc(cx + (x * c - y * s) * R, cy + (x * s + y * c) * R, sp.r * R, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  ctx.restore();
}

// Rods: shade pass then lit pass, round caps make joints seamless.
export function drawStructure(ctx, v, pal, world, kind, opts = {}) {
  const { hoverBranch = -1, time = 0, showDebris = true } = opts;
  const parts = world.parts, rods = world.rods;
  const creakSteps = world.creakSteps();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // a branch (the thing you tap) shows one colour: the load at its most loaded point
  const branchU = new Float64Array(world.branches.length);
  for (const r of rods) if (r.alive && !r.hidden && !r.debris && r.branch >= 0 && r.utilS > branchU[r.branch]) branchU[r.branch] = r.utilS;
  const items = [];
  for (const r of rods) {
    if (!r.alive || r.hidden) continue;
    if (r.debris && !showDebris) continue;
    const a = parts[r.a], b = parts[r.b];
    const [x1, y1] = toScreen(v, a.x, a.y), [x2, y2] = toScreen(v, b.x, b.y);
    const u = r.debris ? 0 : r.branch >= 0 ? branchU[r.branch] : r.utilS;
    const alpha = r.debris ? Math.max(0, 1 - Math.max(0, r.debrisAge - world.p.debrisLife * 0.55) / (world.p.debrisLife * 0.45)) : 1;
    const creak = r.creak > 0 ? Math.min(1, r.creak / creakSteps) : 0;
    const pulse = creak > 0 ? 0.5 + 0.5 * Math.sin(time * 38) : (u > 0.85 ? 0.5 + 0.5 * Math.sin(time * 9) : 0);
    items.push({ r, x1, y1, x2, y2, u, alpha, creak, pulse, w: Math.max(1.5, r.t * v.s) });
  }
  if (kind === 'mold') {
    // halo under everything: grows and brightens with load
    for (const it of items) {
      if (it.r.debris || it.u < 0.08) continue;
      const g = Math.min(1.3, it.u) + it.pulse * 0.25 * (it.u > 0.85 ? 1 : 0);
      ctx.strokeStyle = rgba(pal.halo, 0.05 + 0.22 * g * g);
      ctx.lineWidth = it.w + v.s * (0.04 + 0.42 * g);
      ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
      ctx.strokeStyle = rgba(pal.halo, 0.06 + 0.5 * g * g);
      ctx.lineWidth = it.w + v.s * (0.02 + 0.16 * g);
      ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
    }
  }
  if (kind !== 'mold') {
    for (const it of items) {
      if (it.r.debris || it.u < 0.6) continue;
      const k = Math.min(1, (it.u - 0.6) / 0.4) + it.pulse * 0.3 * (it.u > 0.85 ? 1 : 0);
      ctx.strokeStyle = rgba(it.u > 0.85 ? pal.red : pal.amber, 0.12 + 0.22 * k);
      ctx.lineWidth = it.w + v.s * (0.08 + 0.22 * k);
      ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
    }
  }
  const baseColor = (it) => (kind === 'mold' ? pal.strand : treeRamp(pal, it.u + it.pulse * 0.06));
  for (const it of items) {
    ctx.globalAlpha = it.alpha;
    ctx.strokeStyle = shade(baseColor(it), 0.22);
    ctx.lineWidth = it.w;
    ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
  }
  for (const it of items) {
    ctx.globalAlpha = it.alpha;
    const off = it.w * 0.16;
    ctx.strokeStyle = kind === 'mold' ? tint(baseColor(it), 0.12) : baseColor(it);
    ctx.lineWidth = it.w * 0.6;
    ctx.beginPath(); ctx.moveTo(it.x1 - off, it.y1 - off); ctx.lineTo(it.x2 - off, it.y2 - off); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  drawWounds(ctx, v, pal, world, items, kind);
  // creak cracks: small dark ticks across the stressed end
  for (const it of items) {
    if (!it.creak) continue;
    const end = it.r.mA >= it.r.mB ? 0 : 1;
    const ex = end ? it.x2 : it.x1, ey = end ? it.y2 : it.y1, ox = end ? it.x1 : it.x2, oy = end ? it.y1 : it.y2;
    const dx = ox - ex, dy = oy - ey, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const k = 0.2 + 0.25 * it.creak;
    const cx = ex + dx * k, cy = ey + dy * k;
    ctx.strokeStyle = pal.ink; ctx.lineWidth = Math.max(1.2, it.w * 0.12);
    ctx.beginPath();
    ctx.moveTo(cx + nx * it.w * 0.5, cy + ny * it.w * 0.5);
    ctx.lineTo(cx + dx / l * it.w * 0.15 + nx * it.w * 0.1, cy + dy / l * it.w * 0.15 + ny * it.w * 0.1);
    ctx.lineTo(cx - nx * it.w * 0.15 * it.creak * 2, cy - ny * it.w * 0.15 * it.creak * 2);
    ctx.stroke();
  }
  if (hoverBranch >= 0) {
    const br = world.branches[hoverBranch];
    if (br && !br.removed) {
      ctx.strokeStyle = rgba(pal.ink, 0.85); ctx.lineWidth = 2;
      for (const ri of br.rods) {
        const r = rods[ri]; if (!r.alive || r.debris) continue;
        const a = parts[r.a], b = parts[r.b];
        const [x1, y1] = toScreen(v, a.x, a.y), [x2, y2] = toScreen(v, b.x, b.y);
        const w = Math.max(1.5, r.t * v.s) + 5;
        ctx.globalAlpha = 0.14; ctx.lineWidth = w; ctx.strokeStyle = pal.ink;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
}

// nearest branch to a screen point, within tolerance px
export function pickBranch(world, v, sx, sy, tol = 22) {
  let best = -1, bd = tol;
  for (const r of world.rods) {
    if (!r.alive || r.debris || r.hidden) continue;
    const a = world.parts[r.a], b = world.parts[r.b];
    const [x1, y1] = toScreen(v, a.x, a.y), [x2, y2] = toScreen(v, b.x, b.y);
    const ex = x2 - x1, ey = y2 - y1, l2 = ex * ex + ey * ey || 1;
    let s = ((sx - x1) * ex + (sy - y1) * ey) / l2; s = Math.max(0, Math.min(1, s));
    const d = Math.hypot(sx - (x1 + ex * s), sy - (y1 + ey * s)) - r.t * v.s * 0.5;
    if (d < bd) { bd = d; best = r.branch; }
  }
  return best;
}

const INNER = '#f1e2c4';
function drawWounds(ctx, v, pal, world, items, kind) {
  for (const it of items) {
    const r = it.r; if (!r.brokenA && !r.brokenB) continue;
    ctx.globalAlpha = it.alpha;
    for (const end of [0, 1]) {
      if (end === 0 ? !r.brokenA : !r.brokenB) continue;
      const ex = end ? it.x2 : it.x1, ey = end ? it.y2 : it.y1, ox = end ? it.x1 : it.x2, oy = end ? it.y1 : it.y2;
      const dx = ex - ox, dy = ey - oy, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux, hw = it.w * 0.5;
      if (kind === 'mold') { ctx.fillStyle = tint(pal.strand, 0.35); ctx.beginPath(); ctx.arc(ex, ey, hw * 1.05, 0, Math.PI * 2); ctx.fill(); continue; }
      // jagged torn tip: pale inner wood showing through
      ctx.fillStyle = mix(INNER, pal.bark, 0.15);
      ctx.beginPath();
      ctx.moveTo(ex - ux * hw * 0.9 + nx * hw, ey - uy * hw * 0.9 + ny * hw);
      ctx.lineTo(ex + ux * hw * 0.6 + nx * hw * 0.55, ey + uy * hw * 0.6 + ny * hw * 0.55);
      ctx.lineTo(ex - ux * hw * 0.1 + nx * hw * 0.15, ey - uy * hw * 0.1 + ny * hw * 0.15);
      ctx.lineTo(ex + ux * hw * 0.9 - nx * hw * 0.25, ey + uy * hw * 0.9 - ny * hw * 0.25);
      ctx.lineTo(ex + ux * hw * 0.2 - nx * hw * 0.7, ey + uy * hw * 0.2 - ny * hw * 0.7);
      ctx.lineTo(ex - ux * hw * 0.9 - nx * hw, ey - uy * hw * 0.9 - ny * hw);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  if (!world.scars) return;
  for (const s of world.scars) {
    const q = world.parts[s.j]; if (q.debris) continue;
    const [x, y] = toScreen(v, q.x, q.y); const rr = Math.max(1.5, s.t * v.s * 0.42);
    ctx.fillStyle = kind === 'mold' ? tint(pal.strand, 0.35) : mix(INNER, pal.bark, 0.25);
    ctx.beginPath(); ctx.ellipse(x + Math.cos(s.ang) * rr * 0.5, y - Math.sin(s.ang) * rr * 0.5, rr, rr * 0.7, -s.ang, 0, Math.PI * 2); ctx.fill();
  }
}
