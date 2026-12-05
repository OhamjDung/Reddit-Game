// localStorage stand-in for the Reddit backend. Same method shapes as the Devvit one will have.
import { dailyInfo } from '../core/daily.js';
import { makeRng } from '../core/rng.js';
import { DAILY_TABLE } from '../core/daily-table.js';
const KEY = 'primeline.v1';
const A = ['mossy', 'quiet', 'amber', 'stony', 'lichen', 'dusky', 'brisk', 'hollow', 'gentle', 'thorny', 'sunlit', 'misty', 'rustic', 'nimble', 'woolly'];
const B = ['lantern', 'heron', 'acorn', 'pebble', 'fern', 'kestrel', 'burrow', 'willow', 'thistle', 'otter', 'sparrow', 'cedar', 'beetle', 'marten', 'cairn'];
export const FLAIRS = [[0, 'Counter'], [3, 'Reckoner'], [8, 'Calculator'], [15, 'Prime Mover'], [30, 'One-Liner']];
export class FakeBackend {
  constructor() { try { this.s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { this.s = {}; } }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch {} }
  async getDaily(date = new Date()) { const d = dailyInfo(date); const row = DAILY_TABLE[d.iso] || {}; d.tiers = d.tiers.map((t) => ({ ...t, board: row[t.tier] || null })); d.complete = { ...d.complete, board: row.complete || null }; return d; }
  key(d, t) { return `${d}|${t}`; }
  async getBests(day) { const r = this.s.runs || {}; return Object.fromEntries(['easy', 'medium', 'hard', 'complete'].map((t) => [t, r[this.key(day, t)]?.best ?? null])); }
  async submitRun(day, tier, run) {
    // run = { lines:[[cell,...],...] } ; the real server re-evaluates the lines against the board
    this.s.runs = this.s.runs || {}; const k = this.key(day, tier); const cur = this.s.runs[k] || { best: null, tries: 0 };
    cur.tries++; const n = run.lines.length; const isNewBest = cur.best === null || n < cur.best; if (isNewBest) cur.best = n;
    if (n === 1) this.s.perfects = (this.s.perfects || 0) + 1;
    this.s.runs[k] = cur;
    const st = this.s.streak || { current: 0, longest: 0, lastDay: null };
    if (st.lastDay !== day) { st.current = st.lastDay === day - 1 ? st.current + 1 : 1; st.lastDay = day; st.longest = Math.max(st.longest, st.current); }
    this.s.streak = st; this.save();
    const lb = await this.getLeaderboard(day, tier, 5);
    return { lines: n, best: cur.best, isNewBest, tries: cur.tries, rank: lb.me?.rank ?? null, total: lb.total };
  }
  async getLeaderboard(day, tier, n = 5) {
    const rng = makeRng(`${day}|${tier}|rivals`); const all = [];
    const cnt = 20 + Math.floor(rng() * 40);
    for (let i = 0; i < cnt; i++) all.push({ user: `${rng.pick(A)}_${rng.pick(B)}${rng() < 0.4 ? rng.int(1, 99) : ''}`, score: Math.max(1, Math.round(1 + Math.abs(rng.gauss()) * (tier === 'hard' ? 2.2 : tier === 'medium' ? 1.6 : 1.0))) });
    const mine = this.s.runs?.[this.key(day, tier)]?.best; if (mine != null) all.push({ user: 'you', score: mine, me: true });
    all.sort((a, b) => a.score - b.score || (a.me ? -1 : b.me ? 1 : 0));
    const i = all.findIndex((x) => x.me);
    return { top: all.slice(0, n), me: i >= 0 ? { ...all[i], rank: i + 1 } : null, total: all.length };
  }
  async getStreak() { const st = this.s.streak || { current: 0, longest: 0, lastDay: null }; const today = dailyInfo().dayIndex; const alive = st.lastDay === today || st.lastDay === today - 1; return { current: alive ? st.current : 0, longest: st.longest, playedToday: st.lastDay === today }; }
  async postResultComment(text) { (this.s.comments ||= []).push({ text, at: Date.now() }); this.save(); return { ok: true }; }
  async getFlair() { const p = this.s.perfects || 0; let t = FLAIRS[0][1]; for (const [th, name] of FLAIRS) if (p >= th) t = name; const st = await this.getStreak(); return { title: st.current >= 3 ? `${t} · ${st.current}-day` : t, perfects: p }; }
  async hasPracticed() { return !!this.s.practiced; }
  async setPracticed() { this.s.practiced = true; this.save(); }
}
