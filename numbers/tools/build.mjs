// Submission build: copies Primeline into dist/ WITHOUT the dev panel, tests and tools.
// usage: node tools/build.mjs [outDir]
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist'));
const skip = new Set(['src/ui/admin.js', 'src/core/daily-table.json']);
fs.rmSync(out, { recursive: true, force: true });
const copy = (rel) => {
  const src = path.join(root, rel), dst = path.join(out, rel);
  if (fs.statSync(src).isDirectory()) { for (const f of fs.readdirSync(src)) copy(path.join(rel, f).split(path.sep).join('/')); return; }
  if (skip.has(rel)) return;
  fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst);
};
copy('index.html'); copy('complete.html'); copy('src');
// drop the admin hook line from app.js
const app = path.join(out, 'src/ui/app.js');
fs.writeFileSync(app, fs.readFileSync(app, 'utf8').split('\n').filter((l) => !l.includes("import('./admin.js')")).join('\n'));
console.log('built', out);
