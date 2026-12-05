// In-memory stand-in with the same method shapes as Devvit's redis client (only the methods we use).
export class MemRedis {
  constructor() { this.kv = new Map(); this.h = new Map(); this.z = new Map(); }
  async get(k) { return this.kv.get(k); } async set(k, v) { this.kv.set(k, String(v)); return 'OK'; }
  async hGetAll(k) { return { ...(this.h.get(k) || {}) }; } async hGet(k, f) { return (this.h.get(k) || {})[f]; }
  async hSet(k, o) { this.h.set(k, { ...(this.h.get(k) || {}), ...o }); return Object.keys(o).length; }
  zs(k) { if (!this.z.has(k)) this.z.set(k, new Map()); return this.z.get(k); }
  sorted(k) { return [...this.zs(k).entries()].map(([member, score]) => ({ member, score })).sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : 1)); }
  async zAdd(k, ...ms) { for (const m of ms) this.zs(k).set(m.member, m.score); return ms.length; }
  async zCard(k) { return this.zs(k).size; } async zScore(k, m) { return this.zs(k).get(m); }
  async zRank(k, m) { const i = this.sorted(k).findIndex((x) => x.member === m); return i < 0 ? undefined : i; }
  async zRange(k, a, b, o) { let s = this.sorted(k); if (o?.reverse) s = s.reverse(); return s.slice(a, b + 1); }
}
