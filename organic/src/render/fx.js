// Break effects: splinters (tree) or droplets (slime mold), dust puffs, and a damped screen shake.
// The shake is a standard damped spring (critically under-damped oscillator), the usual primitive for camera shake.
import { toScreen } from './draw.js';
import { shade, tint } from './palette.js';

export class FX {
  constructor() { this.parts = []; this.shake = { x: 0, y: 0, vx: 0, vy: 0 }; }
  burst(v, ev, kind, pal, rng = Math.random) {
    const [x, y] = toScreen(v, ev.x, ev.y);
    const big = ev.type === 'snap' ? 1 : 0.7;
    const n = kind === 'mold' ? 9 : 11;
    const base = kind === 'mold' ? pal.strand : pal.bark;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, sp = (60 + rng() * 220) * big;
      this.parts.push({ kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120 * big, life: 0, max: 0.55 + rng() * 0.45,
        rot: rng() * 6.28, vr: (rng() - 0.5) * 24, len: (4 + rng() * 9) * Math.max(0.7, ev.t * v.s / 12), w: 1.5 + rng() * 2,
        color: rng() < 0.5 ? base : shade(base, 0.25) });
    }
    // a soft dust ring
    this.parts.push({ kind: 'ring', x, y, life: 0, max: 0.45, r0: ev.t * v.s * 0.6, color: kind === 'mold' ? tint(pal.halo, 0.2) : tint(pal.bark, 0.55) });
    if (ev.type === 'snap') this.kick(5 + ev.t * 18);
  }
  kick(k) { const a = Math.random() * 6.28; this.shake.vx += Math.cos(a) * k * 60; this.shake.vy += Math.sin(a) * k * 60; }
  update(dt) {
    const S = this.shake, k = 420, c = 18; // spring constant, damping
    S.vx += (-k * S.x - c * S.vx) * dt; S.vy += (-k * S.y - c * S.vy) * dt; S.x += S.vx * dt; S.y += S.vy * dt;
    for (const p of this.parts) {
      p.life += dt;
      if (p.kind === 'ring') continue;
      p.vy += 900 * dt; p.vx *= 1 - 1.5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    this.parts = this.parts.filter((p) => p.life < p.max);
  }
  draw(ctx) {
    for (const p of this.parts) {
      const u = p.life / p.max;
      ctx.globalAlpha = Math.max(0, 1 - u * u);
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 3 * (1 - u);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r0 + 34 * Math.sqrt(u), 0, Math.PI * 2); ctx.stroke();
      } else if (p.kind === 'mold') {
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.w * 1.4 * (1 - u * 0.6), 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.moveTo(-p.len / 2, 0); ctx.lineTo(p.len / 2, -p.w / 2); ctx.lineTo(p.len / 2, p.w / 2); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }
}
