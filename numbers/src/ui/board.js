// Board view: tiles, drag-a-path input (8 directions, slide back to undo), path drawing, committed lines.
// Pressing the last tile of a committed line picks that line back up, so a long line can be drawn in several drags.
// Once a line exists, a new line may start on a sign: it then works on the number the line before it made.
import { isOp, evaluate, canAppend, canCommit, chain, MIN_LINE } from '../core/evaluate.js';

export const LINE_COLORS = ['#2f6f5e', '#b5523b', '#3b5c7a', '#8a5a2b', '#6a4f8a', '#a8455a', '#4d6a2f', '#2f6680'];

export class BoardView {
  constructor(el, svg, hooks = {}) {
    this.el = el; this.svg = svg; this.hooks = hooks; this.path = []; this.lines = []; this.enabled = true;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', () => this.cancel());
    addEventListener('resize', () => this.layout());
  }
  setBoard(board, { colorOffset = 0 } = {}) {
    this.board = board; this.path = []; this.lines = []; this.colorOffset = colorOffset;
    this.used = new Int32Array(board.tiles.length).fill(-1);
    [...this.el.querySelectorAll('.tile')].forEach((t) => t.remove());
    this.tileEls = board.tiles.map((t, i) => {
      const d = document.createElement('div'); d.className = 'tile' + (isOp(t) ? ' op' : ''); d.textContent = t; d.dataset.i = i;
      d.setAttribute('aria-label', isOp(t) ? { '+': 'plus', '−': 'minus', '×': 'times', '÷': 'divided by' }[t] : t);
      this.el.appendChild(d); return d;
    });
    this.layout(); this.render();
  }
  layout() {
    if (!this.board) return;
    const { cols, rows } = this.board;
    const wrap = this.el.parentElement.getBoundingClientRect();
    const availW = Math.min(innerWidth - 24, 540), availH = Math.max(200, wrap.height - 8);
    const gap = Math.round(Math.min(10, Math.max(5, availW / cols * 0.12)));
    const cell = Math.floor(Math.min(68, (availW - gap * (cols - 1)) / cols, (availH - gap * (rows - 1)) / rows));
    document.documentElement.style.setProperty('--cell', cell + 'px'); document.documentElement.style.setProperty('--gap', gap + 'px');
    this.el.style.gridTemplateColumns = `repeat(${cols}, var(--cell))`;
    this.cell = cell; this.gap = gap;
    requestAnimationFrame(() => this.render());
  }
  center(i) { const { cols } = this.board; const x = i % cols, y = (i / cols) | 0; return [x * (this.cell + this.gap) + this.cell / 2, y * (this.cell + this.gap) + this.cell / 2]; }
  local(e) { const r = this.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  hit(x, y, frac) {
    const { cols, rows } = this.board; const step = this.cell + this.gap;
    const cx = Math.floor(x / step), cy = Math.floor(y / step);
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return -1;
    const i = cy * cols + cx; const [px, py] = this.center(i);
    return Math.hypot(x - px, y - py) <= this.cell * frac ? i : -1;
  }
  adjacent(a, b) { const { cols } = this.board; return Math.abs((a % cols) - (b % cols)) <= 1 && Math.abs(((a / cols) | 0) - ((b / cols) | 0)) <= 1 && a !== b; }
  tokens(p = this.path) { return p.map((i) => this.board.tiles[i]); }
  down(e) {
    if (!this.enabled) return;
    const [x, y] = this.local(e); const i = this.hit(x, y, 0.62); if (i < 0) return;
    if (this.used[i] >= 0) {
      const k = this.used[i], line = this.lines[k];
      if (line.cells[line.cells.length - 1] === i) { this.reopen(k, e); return; }
      this.refuse(i, 'used'); return;
    }
    if (isOp(this.board.tiles[i]) && !this.lines.length) { this.refuse(i, 'opStart'); return; }
    this.el.setPointerCapture(e.pointerId);
    this.dragging = true; this.path = [i]; this.lastPt = [e.clientX, e.clientY]; this.changed();
  }
  move(e) {
    if (!this.dragging) return;
    this.lastPt = [e.clientX, e.clientY];
    const [x, y] = this.local(e); const i = this.hit(x, y, 0.44);
    if (i >= 0 && i !== this.path[this.path.length - 1]) {
      const p = this.path;
      if (p.length >= 2 && i === p[p.length - 2]) { p.pop(); this.changed(); }
      else if (!p.includes(i) && this.adjacent(p[p.length - 1], i)) {
        if (this.used[i] >= 0) this.refuse(i, 'used');
        else if (!canAppend(this.tokens(), this.board.tiles[i])) this.refuse(i, 'doubleOp');
        else { p.push(i); this.changed(); }
      }
    }
    this.hooks.onPointer?.(this.lastPt, this.path.length > 0);
  }
  // Pick committed line k back up for more drawing. It keeps its place in the order (the order spells the target).
  reopen(k, e) {
    const line = this.lines[k];
    this.lines.splice(k, 1); this.reopened = { line, k }; this.recolor();
    this.el.setPointerCapture(e.pointerId);
    this.dragging = true; this.path = line.cells.slice(); this.lastPt = [e.clientX, e.clientY];
    this.hooks.onReopen?.(); this.changed();
  }
  // Put a picked-up line back as it was (the new drag did not make a line).
  restoreReopened() { if (!this.reopened) return; this.lines.splice(this.reopened.k, 0, this.reopened.line); this.reopened = null; this.recolor(); this.hooks.onReopen?.(); }
  recolor() { this.used.fill(-1); this.lines.forEach((l, j) => { l.color = LINE_COLORS[(j + this.colorOffset) % LINE_COLORS.length]; l.cells.forEach((c) => (this.used[c] = j)); }); }
  // Where the line being drawn goes in the order: back in its old place if it was picked up, else at the end.
  at() { return this.reopened ? this.reopened.k : this.lines.length; }
  // The number a line starting on a sign would work on: what the line before it makes (null for the first line).
  base() { const at = this.at(); return at ? chain(this.lines.slice(0, at).map((l) => l.tokens)).after[at - 1] : null; }
  up() {
    if (!this.dragging) return; this.dragging = false;
    const toks = this.tokens(), at = this.at();
    // A line that is fine on its own can still fail in the order: a sign line that takes the number below zero or
    // divides by zero, or a picked-up line whose new value makes a sign line after it fail.
    let why = null;
    if (canCommit(toks)) { const next = this.lines.map((l) => l.tokens); next.splice(at, 0, toks); why = chain(next).error?.why ?? null; }
    if (canCommit(toks) && !why) {
      const r = evaluate(toks);
      const line = { cells: this.path.slice(), tokens: toks, value: r.value, sign: r.sign, color: '' };
      this.reopened = null;
      this.lines.splice(at, 0, line); this.recolor();
      this.path = []; this.render(); this.hooks.onCommit?.(line);
    } else {
      const r = evaluate(toks);
      if (why) this.hooks.onRefuse?.(why === 'negative' ? 'chainNegative' : why);
      else if (toks.length && toks.length < MIN_LINE) this.hooks.onRefuse?.('short');
      else if (r.endsOnDigit && r.value < 0) this.hooks.onRefuse?.('negative');
      else if (toks.length > 1) this.hooks.onRefuse?.('endsOnOp');
      this.path.forEach((c) => this.shake(c));
      this.path = []; this.restoreReopened(); this.render(); this.hooks.onPath?.([], null);
    }
    this.hooks.onPointer?.(null, false);
  }
  cancel() { this.dragging = false; this.path = []; this.restoreReopened(); this.render(); this.hooks.onPath?.([], null); this.hooks.onPointer?.(null, false); }
  removeLine(k) { this.lines.splice(k, 1); this.recolor(); this.render(); }
  clear() { this.lines = []; this.used.fill(-1); this.path = []; this.reopened = null; this.render(); }
  refuse(i, why) { this.shake(i); this.hooks.onRefuse?.(why); }
  shake(i) { const t = this.tileEls[i]; t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); setTimeout(() => t.classList.remove('shake'), 340); }
  changed() { this.render(); const toks = this.tokens(); this.hooks.onPath?.(toks, toks.length ? evaluate(toks) : null, this.base()); }
  wave() { this.tileEls.forEach((t, i) => { const { cols } = this.board; const d = ((i % cols) + ((i / cols) | 0)) * 45; setTimeout(() => { t.classList.remove('wave'); void t.offsetWidth; t.classList.add('wave'); }, d); }); }
  render() {
    if (!this.board || !this.cell) return;
    this.tileEls.forEach((t, i) => {
      const u = this.used[i];
      t.classList.toggle('on', this.path.includes(i));
      t.classList.toggle('used', u >= 0 && !this.path.includes(i));
      t.style.setProperty('--c', u >= 0 ? this.lines[u].color : '');
    });
    const W = this.board.cols * (this.cell + this.gap) - this.gap, H = this.board.rows * (this.cell + this.gap) - this.gap;
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const d = (cells) => cells.map((c, k) => { const [x, y] = this.center(c); return `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(' ');
    let html = '';
    for (const l of this.lines) html += `<path d="${d(l.cells)}" stroke="${l.color}" stroke-width="${(this.cell * 0.2).toFixed(1)}" opacity=".55"/>`;
    if (this.path.length > 1) html += `<path d="${d(this.path)}" stroke="var(--ink)" stroke-width="${(this.cell * 0.24).toFixed(1)}"/>`;
    this.svg.innerHTML = html;
  }
}
