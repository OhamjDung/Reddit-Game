// Canvas drawing for the structure, boulder and terrain. Flat, two-tone, no outlines.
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

// Solid rock: the ground, cliffs, a wall or a beam, each a box in world units. A darker lip marks every
// face that is on screen, so a cliff edge or the underside of a beam reads as a surface.
export function drawTerrain(ctx, v, pal, terrain) {
  const lip = Math.max(2, v.s * 0.06), dark = shade(pal.ground, 0.08);
  for (const T of terrain) {
    const [ax, ay] = toScreen(v, T.x0, T.y1), [bx, by] = toScreen(v, T.x1, T.y0); // ay: top edge on screen, by: bottom edge
    const x0 = Math.max(-2, ax), x1 = Math.min(v.w + 2, bx), y0 = Math.max(-2, ay), y1 = Math.min(v.h + 2, by);
    if (x1 <= x0 || y1 <= y0) continue;
    ctx.fillStyle = pal.ground; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = dark;
    if (ay >= 0 && ay <= v.h) ctx.fillRect(x0, ay, x1 - x0, lip);
    if (by >= 0 && by <= v.h) ctx.fillRect(x0, by - lip, x1 - x0, lip);
    if (ax >= 0 && ax <= v.w) ctx.fillRect(ax, y0, lip, y1 - y0);
    if (bx >= 0 && bx <= v.w) ctx.fillRect(bx - lip, y0, lip, y1 - y0);
  }
}
const FLOOR_BOX = [{ x0: -1e3, x1: 1e3, y0: -1e3, y1: 0 }];
export function drawGround(ctx, v, pal) { drawTerrain(ctx, v, pal, FLOOR_BOX); }

// Load glow. How bright and wide = how much of the stone's weight passes through the branch, measured against
// the busiest branch on screen right now (so the main load paths always stand out, and you can watch the load
// move when you cut). Colour = how close that branch is to breaking: orange with room to spare, red near its limit.
export const GLOW_SAFE = '#f2661c';
export function glowColor(pal, u) {
  if (u <= 0.35) return GLOW_SAFE;
  return mix(GLOW_SAFE, pal.red, Math.min(1, (u - 0.35) / 0.6));
}
export function glowStrength(share, u, ref = 1) {
  const k = Math.min(1, Math.max(0, share / ref));
  const fromShare = Math.pow(Math.max(0, (k - 0.08) / 0.92), 1.4);
  const nearBreak = u > 0.6 ? Math.min(1, (u - 0.6) / 0.4) : 0; // a thin strand close to snapping shows even if it carries little
  return Math.max(fromShare, nearBreak);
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
  const { hoverBranch = -1, markBranch = -1, time = 0, showDebris = true } = opts;
  const parts = world.parts, rods = world.rods;
  const creakSteps = world.creakSteps();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // the tutorial's "break this one": a soft halo under the branch that swells and fades
  const mb = markBranch >= 0 ? world.branches[markBranch] : null;
  if (mb && !mb.removed) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
    ctx.strokeStyle = pal.ink;
    for (const ri of mb.rods) {
      const r = rods[ri]; if (!r.alive || r.debris) continue;
      const [x1, y1] = toScreen(v, parts[r.a].x, parts[r.a].y), [x2, y2] = toScreen(v, parts[r.b].x, parts[r.b].y);
      ctx.globalAlpha = 0.1 + 0.16 * pulse; ctx.lineWidth = Math.max(1.5, r.t * v.s) + 12 + 10 * pulse;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // a branch (the thing you tap) shows one glow: its strain and weight share at its most loaded point
  const branchU = new Float64Array(world.branches.length), branchS = new Float64Array(world.branches.length);
  for (const r of rods) {
    if (!r.alive || r.hidden || r.debris || r.branch < 0) continue;
    if (r.utilS > branchU[r.branch]) branchU[r.branch] = r.utilS;
    if (r.shareS > branchS[r.branch]) branchS[r.branch] = r.shareS;
  }
  // the busiest branch now, followed slowly so a snap's jolt doesn't flash the whole web
  let top = 0; for (const x of branchS) if (x > top) top = x;
  world.glowRef = world.glowRef ? world.glowRef + (Math.max(0.3, top) - world.glowRef) * 0.08 : Math.max(0.3, top);
  const items = [];
  for (const r of rods) {
    if (!r.alive || r.hidden) continue;
    if (r.debris && !showDebris) continue;
    const a = parts[r.a], b = parts[r.b];
    const [x1, y1] = toScreen(v, a.x, a.y), [x2, y2] = toScreen(v, b.x, b.y);
    const u = r.debris ? 0 : r.branch >= 0 ? branchU[r.branch] : r.utilS;
    const share = r.debris ? 0 : r.branch >= 0 ? branchS[r.branch] : r.shareS;
    const alpha = r.debris ? Math.max(0, 1 - Math.max(0, r.debrisAge - world.p.debrisLife * 0.55) / (world.p.debrisLife * 0.45)) : 1;
    const creak = r.creak > 0 ? Math.min(1, r.creak / creakSteps) : 0;
    const pulse = creak > 0 ? 0.5 + 0.5 * Math.sin(time * 38) : (u > 0.85 ? 0.5 + 0.5 * Math.sin(time * 9) : 0);
    const k = r.debris ? 0 : glowStrength(share, u, world.glowRef);
    items.push({ r, x1, y1, x2, y2, u, share, k, gcol: glowColor(pal, u), alpha, creak, pulse, w: Math.max(1.5, r.t * v.s) });
  }
  // glow under everything (see glowStrength / glowColor)
  for (const it of items) {
    if (it.r.debris) continue;
    const k = it.k; if (k < 0.02) continue;
    const g = Math.min(1.15, k + it.pulse * 0.2 * (it.u > 0.85 ? 1 : 0));
    const col = it.gcol;
    ctx.strokeStyle = rgba(col, 0.07 + 0.33 * g);
    ctx.lineWidth = it.w + Math.max(v.s * (0.06 + 0.5 * g), 16 * g);
    ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
    ctx.strokeStyle = rgba(col, 0.12 + 0.7 * g);
    ctx.lineWidth = it.w + Math.max(v.s * (0.03 + 0.2 * g), 6 * g);
    ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
  }
  // a slime-mold strand itself takes on the glow colour as it carries more of the weight
  const baseColor = (it) => (kind === 'mold' ? (it.k > 0.02 ? mix(pal.strand, it.gcol, 0.8 * Math.min(1, it.k)) : pal.strand) : treeRamp(pal, it.u + it.pulse * 0.06));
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
  // on top of everything, a pulsing ring round the middle of the marked branch, so it shows even on a bright glow
  if (mb && !mb.removed) {
    const r = rods[mb.rods[Math.floor(mb.rods.length / 2)]];
    if (r && r.alive && !r.debris) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
      const [x1, y1] = toScreen(v, parts[r.a].x, parts[r.a].y), [x2, y2] = toScreen(v, parts[r.b].x, parts[r.b].y);
      ctx.strokeStyle = pal.ink; ctx.lineWidth = 2; ctx.globalAlpha = 0.55 + 0.35 * pulse;
      ctx.beginPath(); ctx.arc((x1 + x2) / 2, (y1 + y2) / 2, Math.max(1.5, r.t * v.s) / 2 + 12 + 5 * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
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
