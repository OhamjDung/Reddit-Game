// localStorage stand-in for the Reddit backend. Same method shapes as the real one will have.
import { dailyInfo } from '../core/daily.js';
import { makeRng } from '../core/rng.js';
import { DAILY_TABLE } from '../core/daily-table.js';

const KEY = 'stonecradle.v1';
const A = ['mossy', 'quiet', 'amber', 'stony', 'lichen', 'dusky', 'brisk', 'hollow', 'gentle', 'thorny', 'sunlit', 'misty', 'rustic', 'nimble', 'woolly'];
const B = ['lantern', 'heron', 'acorn', 'pebble', 'fern', 'kestrel', 'burrow', 'willow', 'thistle', 'otter', 'sparrow', 'cedar', 'beetle', 'marten', 'cairn'];
export const FLAIRS = [[0, 'Sapling'], [0.2, 'Pruner'], [0.4, 'Arborist'], [0.6, 'Stonekeeper'], [0.75, 'Heartwood']];

export class FakeBackend {
  constructor() { this.s = this.load(); }
  load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch {} }
  async getUser() { return { name: 'you' }; }
  async getDaily(date = new Date()) {
    const d = dailyInfo(date);
    const row = DAILY_TABLE[d.iso] || {};
    d.tiers = d.tiers.map((t) => ({ ...t, sub: row[t.tier]?.sub ?? null, par: row[t.tier]?.par ?? null }));
    return d;
  }
  key(day, tier) { return `${day}|${tier}`; }
  async getBests(day) { const r = this.s.runs || {}; return Object.fromEntries(['easy', 'medium', 'hard'].map((t) => [t, r[this.key(day, t)]?.best ?? null])); }
  async submitRun(day, tier, run) {
    // the real server re-runs run.cuts to compute the score; the fake trusts the client
    this.s.runs = this.s.runs || {};
    const k = this.key(day, tier), cur = this.s.runs[k] || { best: null, attempts: 0 };
    cur.attempts++;
    const isNewBest = cur.best === null || run.score > cur.best;
    if (isNewBest) { cur.best = run.score; cur.cuts = run.cuts; }
    this.s.runs[k] = cur;
    const st = this.s.streak || { current: 0, longest: 0, lastDay: null };
    if (st.lastDay !== day) { st.current = st.lastDay === day - 1 ? st.current + 1 : 1; st.lastDay = day; st.longest = Math.max(st.longest, st.current); }
    this.s.streak = st; this.save();
    const lb = await this.getLeaderboard(day, tier, 5);
    return { score: run.score, best: cur.best, isNewBest, attempts: cur.attempts, rank: lb.me?.rank ?? null, total: lb.total };
  }
  rivals(day, tier, par) {
    const rng = makeRng(`${day}|${tier}|rivals`); const n = 18 + Math.floor(rng() * 40); const out = [];
    const mid = par ?? 0.35;
    for (let i = 0; i < n; i++) out.push({ user: `${rng.pick(A)}_${rng.pick(B)}${rng() < 0.4 ? rng.int(1, 99) : ''}`, score: Math.max(0, Math.min(0.92, mid + rng.gauss() * 0.14)) });
    return out;
  }
  async getLeaderboard(day, tier, n = 5) {
    const d = await this.getDaily(); const par = d.dayIndex === day ? d.tiers.find((t) => t.tier === tier)?.par : null;
    const all = this.rivals(day, tier, par);
    const mine = this.s.runs?.[this.key(day, tier)]?.best;
    if (mine != null) all.push({ user: 'you', score: mine, me: true });
    all.sort((a, b) => b.score - a.score);
    const meI = all.findIndex((x) => x.me);
    return { top: all.slice(0, n), me: meI >= 0 ? { ...all[meI], rank: meI + 1 } : null, total: all.length };
  }
  async getStreak() { const st = this.s.streak || { current: 0, longest: 0, lastDay: null }; const today = dailyInfo().dayIndex; const alive = st.lastDay === today || st.lastDay === today - 1; return { current: alive ? st.current : 0, longest: st.longest, playedToday: st.lastDay === today }; }
  async postResultComment(text, imageUrl) { this.s.comments = this.s.comments || []; this.s.comments.push({ text, hasImage: !!imageUrl, at: Date.now() }); this.save(); return { ok: true }; }
  async getFlair() {
    const best = Math.max(0, ...Object.values(this.s.runs || {}).map((r) => r.best || 0));
    let title = FLAIRS[0][1]; for (const [th, t] of FLAIRS) if (best >= th) title = t;
    const st = await this.getStreak();
    return { title: st.current >= 3 ? `${title} · ${st.current}-day` : title };
  }
  async hasPracticed() { return !!this.s.practiced; }
  async setPracticed() { this.s.practiced = true; this.save(); }
}
