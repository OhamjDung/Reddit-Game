// Minimal JSON-schema check of devvit.json against the schema shipped in @devvit/shared-types
// (supports the keywords that file uses: type, required, properties, additionalProperties,
// patternProperties, enum, pattern, items, oneOf, $ref). No validator ships with the packages.
import fs from 'node:fs';
const schema = JSON.parse(fs.readFileSync('node_modules/@devvit/shared-types/schemas/config-file.v1.json', 'utf8'));
const cfg = JSON.parse(fs.readFileSync('devvit.json', 'utf8'));
const errs = [];
const resolve = (s) => (s.$ref ? resolve(s.$ref.split('/').slice(1).reduce((o, k) => o[k], schema)) : s);
const typeOk = (t, v) => t === 'array' ? Array.isArray(v) : t === 'object' ? v && typeof v === 'object' && !Array.isArray(v) : t === 'integer' ? Number.isInteger(v) : typeof v === t;
function check(s0, v, at, out = errs) {
  const s = resolve(s0); const before = out.length;
  if (s.$ref === undefined && s0.$ref && s0.properties) check({ ...s0, $ref: undefined }, v, at, out);
  if (s.oneOf) { const okN = s.oneOf.filter((o) => { const e = []; check(o, v, at, e); return !e.length; }).length; if (okN !== 1) out.push(`${at}: matches ${okN} of oneOf`); return; }
  if (s.type && ![].concat(s.type).some((t) => typeOk(t, v))) { out.push(`${at}: expected ${s.type}`); return; }
  if (s.enum && !s.enum.includes(v)) out.push(`${at}: ${JSON.stringify(v)} not in ${JSON.stringify(s.enum)}`);
  if (s.pattern && typeof v === 'string' && !new RegExp(s.pattern).test(v)) out.push(`${at}: "${v}" fails ${s.pattern}`);
  if (Array.isArray(v) && s.items) v.forEach((x, i) => check(s.items, x, `${at}[${i}]`, out));
  if (typeOk('object', v)) {
    for (const r of s.required || []) if (!(r in v)) out.push(`${at}: missing ${r}`);
    for (const [k, x] of Object.entries(v)) {
      if (s.properties?.[k]) { check(s.properties[k], x, `${at}.${k}`, out); continue; }
      const pp = Object.entries(s.patternProperties || {}).find(([p]) => new RegExp(p).test(k));
      if (pp) { check(pp[1], x, `${at}.${k}`, out); continue; }
      if (s.additionalProperties === false) out.push(`${at}: unknown key "${k}"`);
    }
  }
  return out.length === before;
}
check(schema, cfg, 'devvit.json');
console.log(errs.length ? 'FAIL\n' + errs.join('\n') : 'devvit.json passes the packaged config-file.v1 schema'); process.exit(errs.length ? 1 : 0);
