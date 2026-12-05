// Play view: simulation loop, input, drawing. No DOM beyond the canvas it is given.
import { Run } from '../core/rules.js';
import { fitView, drawTerrain, drawBoulder, drawStructure, pickBranch, makeBoulderShape, toWorld } from '../render/draw.js';
import { FLOOR } from '../core/physics.js';
import { FX } from '../render/fx.js';
import { sfx } from './sfx.js';

export class Game {
  constructor(canvas, hooks = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.hooks = hooks;
    this.fx = new FX(); this.level = null; this.run = null; this.active = false; this.paused = false;
    this.hover = -1; this.press = null; this.T = 0; this.acc = 0; this.last = 0; this.ended = false;
    // guide (tutorial only): { only: branch id } marks that branch and ignores taps on any other; { only: -1 } blocks all taps
    this.guide = null;
    this.admin = { dragBoulder: false, dragging: false };
    this.layout = { padTop: 96, padBottom: 34 };
    addEventListener('resize', () => this.resize());
    const c = this.cv;
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointerup', (e) => this.onUp(e));
    c.addEventListener('pointercancel', () => { this.press = null; });
    c.addEventListener('pointerleave', () => { if (!this.press) this.hover = -1; });
    requestAnimationFrame((t) => this.frame(t));
  }
  load(level, palette, { practice = false } = {}) {
    this.level = level; this.pal = palette; this.practice = practice; this.guide = null;
    this.shape = makeBoulderShape(level.seed || 7);
    this.run = new Run(level); this.fx = new FX(); this.ended = false; this.hover = -1; this.press = null;
    this.snapshotUrl = null; this.resize(); this.active = true;
    this.hooks.onScore?.(0, 0, true);
  }
  stop() { this.active = false; }
  resize() {
    const d = Math.min(2, devicePixelRatio || 1); this.dpr = d;
    this.cv.width = innerWidth * d; this.cv.height = innerHeight * d;
    this.ctx.setTransform(d, 0, 0, d, 0, 0);
    if (this.level) this.view = fitView(this.level.bounds, innerWidth, innerHeight, { padTop: this.layout.padTop, padBottom: this.layout.padBottom, padX: 18, groundBand: this.level.viewBand ?? 0.08 });
  }
  pos(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  canCut() { return this.active && this.run && !this.run.failed && !this.ended; }
  // the branch under the pointer, if the guide allows it
  pickAt(x, y, e) {
    const b = pickBranch(this.level.world, this.view, x, y, e.pointerType === 'touch' ? 26 : 18);
    return this.guide && b !== this.guide.only ? -1 : b;
  }
  onMove(e) {
    if (!this.level) return;
    const [x, y] = this.pos(e);
    if (this.admin.dragging) { const [wx, wy] = toWorld(this.view, x, y); const B = this.level.world.boulder; B.x = wx; B.y = wy; B.px = wx; B.py = wy; B.vx = B.vy = 0; return; }
    if (!this.canCut()) { this.hover = -1; return; }
    const b = this.pickAt(x, y, e);
    if (this.press) { this.press.over = b === this.press.branch; } else this.hover = b;
    this.cv.style.cursor = b >= 0 ? 'pointer' : 'default';
  }
  onDown(e) {
    if (!this.level) return;
    const [x, y] = this.pos(e);
    if (this.admin.dragBoulder) {
      const [wx, wy] = toWorld(this.view, x, y); const B = this.level.world.boulder;
      if (Math.hypot(wx - B.x, wy - B.y) < B.r * 1.3) { this.admin.dragging = true; B.held = true; this.cv.setPointerCapture(e.pointerId); return; }
    }
    if (!this.canCut()) return;
    const b = this.pickAt(x, y, e);
    if (b < 0 && this.guide) this.hooks.onGuideMiss?.();
    if (b >= 0) { this.press = { branch: b, over: true }; this.hover = b; this.cv.setPointerCapture(e.pointerId); }
  }
  onUp() {
    if (this.admin.dragging) { this.admin.dragging = false; const B = this.level.world.boulder; B.held = false; B.lastContactStep = this.level.world.step; this.level.restY = B.y; return; }
    const p = this.press; this.press = null;
    if (p && p.over && this.canCut()) {
      if (this.run.cut(p.branch)) { this.hooks.onCut?.(this.run.cuts.length); this.hover = -1; }
    }
  }
  finish(reason) {
    if (this.ended) return; this.ended = true;
    const run = this.run;
    this.hooks.onEnd?.({ score: run.safe, cuts: run.cuts.slice(), failed: run.failed, reason, image: this.snapshotUrl });
  }
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; this.T += dt;
    if (!this.level || !this.view) return;
    const w = this.level.world;
    if (this.active && !this.paused) {
      this.acc += dt; let n = 0;
      while (this.acc >= w.p.dt && n < 4) { this.run.tick(); this.acc -= w.p.dt; n++; }
      if (n === 4) this.acc = 0;
    }
    for (const ev of w.events) {
      if (ev.type === 'cut' || ev.type === 'snap') { this.fx.burst(this.view, ev, this.level.kind === 'mold' ? 'mold' : 'tree', this.pal); sfx(ev.type, ev); this.hooks.onBreak?.(ev); }
      if (ev.type === 'bank') { sfx('bank', ev); this.hooks.onBank?.(ev.score); this.captureSoon = true; }
      if (ev.type === 'fail') { sfx('fail', ev); this.hooks.onFail?.(ev.why); this.fx.kick(14); setTimeout(() => this.finish('fail'), 1900); }
      if (ev.type === 'creak') { sfx('creak', ev); this.hooks.onCreak?.(ev); }
      if (ev.type === 'debris') sfx('debris', ev);
    }
    w.events = [];
    if (this.run && this.active) this.hooks.onScore?.(this.run.failed ? this.run.safe : this.run.live, this.run.safe, this.run.failed ? true : this.run.settled);
    this.fx.update(dt);
    this.draw();
    if (this.captureSoon) { this.captureSoon = false; try { this.snapshotUrl = this.cv.toDataURL('image/png'); } catch {} }
  }
  draw() {
    const ctx = this.ctx, v = this.view, pal = this.pal, w = this.level.world;
    ctx.save();
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.translate(this.fx.shake.x, this.fx.shake.y);
    drawTerrain(ctx, v, pal, this.level.terrain || FLOOR);
    const hb = this.press ? (this.press.over ? this.press.branch : -1) : this.hover;
    drawStructure(ctx, v, pal, w, this.level.kind === 'mold' ? 'mold' : 'tree', { hoverBranch: this.canCut() ? hb : -1, markBranch: this.guide && this.canCut() ? this.guide.only : -1, time: this.T });
    drawBoulder(ctx, v, pal, w.boulder, this.shape);
    this.fx.draw(ctx);
    ctx.restore();
  }
}
