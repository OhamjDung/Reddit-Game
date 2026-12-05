// Replaces organic/src/backend/api.js in the Devvit build: same methods, backed by the app's /api routes.
const get = async (p) => { const r = await fetch(`/api${p}`); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText); return r.json(); };
const post = async (p, body) => { const r = await fetch(`/api${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText); return r.json(); };
class DevvitBackend {
  async getUser() { return get('/user'); }
  async getDaily() { return get('/daily'); }
  async getBests(day) { return get(`/bests/${day}`); }
  async submitRun(day, tier, run) { return post('/run', { day, tier, run }); }
  async getLeaderboard(day, tier, n = 5) { return get(`/leaderboard/${day}/${tier}?n=${n}`); }
  async getStreak() { return get('/streak'); }
  async postResultComment(text) { return post('/comment', { text }); }   // image not sent: Reddit comments here are text
  async getFlair() { return get('/flair'); }
  async hasPracticed() { return (await get('/practiced')).practiced; }
  async setPracticed() { return post('/practiced', {}); }
}
export const api = new DevvitBackend();
