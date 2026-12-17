#!/usr/bin/env node
// Identity Engine sync (IDENTITY-PEOPLE-001). Keeps every hard-coded account list in a repo
// generated from one registry. Pure local file work: no network, no tokens.
//
//   node sync.mjs check [--repo DIR]                 fail if any marked list differs from the registry
//   node sync.mjs write [--repo DIR] [--vendor DIR]  rewrite marked lists; --vendor also copies
//                                                    people.v1.js + sync.mjs + identity-lock.json
//
// Registry: people.json beside this script (shared-engines), otherwise the DATA block of the
// vendored people.v1.js beside it (consumer repos), so consumer CI needs no other checkout.
//
// Marker (valid inside JS, Firestore/Storage rules, Apps Script), written without the spaces:
//   / *@identity KIND* / ...generated... / *@end* /
// KIND:
//   superusers:SITE            ['a', 'b']  emails whose person is superuser on SITE (SITE may be an alias)
//   superusers:all             ['a', 'b']  superuser on every registered site
//   superuser-map:S1,S2        {S1: [...], S2: [...]}
//   emails:PERSON              ['a', 'b']  every login of one person
//   people-data                registry JSON (used by people.v1.js)
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname, relative, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const OPEN = '/*' + '@identity ', CLOSE = '/*' + '@end*/';
const MARKER = new RegExp(OPEN.replace(/[/*]/g, '\\$&') + '([^*]+?)\\*\\/([\\s\\S]*?)' + CLOSE.replace(/[/*]/g, '\\$&'), 'g');
const EXT = new Set(['.js', '.mjs', '.cjs', '.html', '.rules', '.fragment', '.gs', '.ts']);
const SKIP_DIRS = new Set(['.git', 'node_modules', '.wrangler', '.firebase']);
const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const KEY = /^[a-z][a-z0-9-]*$/;

export function validate(data) {
  const errs = [];
  if (!data || data.version !== 1) errs.push('version must be 1');
  const sites = Object.keys(data?.sites || {});
  if (!sites.length) errs.push('sites must not be empty');
  for (const s of sites) if (!KEY.test(s)) errs.push('bad site key ' + s);
  for (const [a, s] of Object.entries(data?.siteAliases || {})) if (!KEY.test(a) || !sites.includes(s)) errs.push('bad alias ' + a);
  const ids = new Set(), seen = new Set();
  for (const p of Array.isArray(data?.people) ? data.people : (errs.push('people must be an array'), [])) {
    if (!KEY.test(p?.id || '') || ids.has(p.id)) errs.push('bad or duplicate person id ' + p?.id);
    ids.add(p?.id);
    if (!Array.isArray(p?.emails) || !p.emails.length) errs.push(p?.id + ': emails required');
    for (const e of p?.emails || []) {
      if (typeof e !== 'string' || e !== e.trim().toLowerCase() || !EMAIL.test(e)) errs.push(p.id + ': email must be lowercase and valid: ' + e);
      if (seen.has(e)) errs.push('email listed twice: ' + e);
      seen.add(e);
    }
    for (const [s, r] of Object.entries(p?.roles || {})) {
      if (!sites.includes(s)) errs.push(p.id + ': unknown site ' + s);
      if (!KEY.test(String(r))) errs.push(p.id + ': bad role ' + r);
    }
  }
  if (errs.length) throw new Error('people registry invalid:\n  ' + errs.join('\n  '));
  return data;
}

export function loadRegistry(dir = HERE) {
  const json = join(dir, 'people.json');
  if (existsSync(json)) return { data: validate(JSON.parse(readFileSync(json, 'utf8'))), source: 'people.json' };
  const mod = readFileSync(join(dir, 'people.v1.js'), 'utf8');
  for (const m of mod.matchAll(MARKER)) if (m[1].trim() === 'people-data') return { data: validate(JSON.parse(m[2])), source: 'people.v1.js' };
  throw new Error('no registry found beside ' + dir);
}

const canon = data => JSON.stringify(data);
export const dataSha = data => createHash('sha256').update(canon(data)).digest('hex');
const list = a => '[' + a.map(e => "'" + e + "'").join(', ') + ']';

function site(data, s) {
  const k = (data.siteAliases || {})[s] || s;
  if (!Object.hasOwn(data.sites, k)) throw new Error('unknown site ' + s);
  return k;
}
function superusers(data, s) {
  if (s === 'all') {
    const all = Object.keys(data.sites);
    return data.people.filter(p => all.every(k => p.roles?.[k] === 'superuser')).flatMap(p => p.emails);
  }
  const k = site(data, s);
  return data.people.filter(p => p.roles?.[k] === 'superuser').flatMap(p => p.emails);
}

export function render(data, kind) {
  const [type, arg = ''] = kind.trim().split(':');
  if (type === 'people-data') return canon(data);
  if (type === 'superusers') return list(superusers(data, arg));
  if (type === 'superuser-map') return '{' + arg.split(',').map(s => s + ': ' + list(superusers(data, s))).join(', ') + '}';
  if (type === 'emails') {
    const p = data.people.find(x => x.id === arg);
    if (!p) throw new Error('unknown person ' + arg);
    return list(p.emails);
  }
  throw new Error('unknown marker kind ' + kind);
}

export function transform(text, data) {
  const found = [];
  const out = text.replace(MARKER, (all, kind, body) => {
    const next = render(data, kind);
    found.push({ kind: kind.trim(), changed: body !== next });
    return OPEN + kind + '*/' + next + CLOSE;
  });
  return { text: out, found };
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name), st = statSync(p);
    if (st.isDirectory()) { if (!SKIP_DIRS.has(name)) yield* walk(p); }
    else if (EXT.has(extname(name)) && st.size < 5e6) yield p;
  }
}

export function run(mode, repo, { vendor, data, log = console.log } = {}) {
  const reg = data ? { data: validate(data), source: 'argument' } : loadRegistry();
  const drift = [], touched = [];
  let markers = 0;
  if (vendor) {
    if (reg.source !== 'people.json') throw new Error('--vendor needs the shared-engines registry (people.json)');
    const dest = resolve(repo, vendor);
    mkdirSync(dest, { recursive: true });
    const mod = transform(readFileSync(join(HERE, 'people.v1.js'), 'utf8'), reg.data).text;
    if (mode === 'write') {
      writeFileSync(join(dest, 'people.v1.js'), mod);
      copyFileSync(fileURLToPath(import.meta.url), join(dest, 'sync.mjs'));
      let revision = null;
      try { revision = execFileSync('git', ['-C', HERE, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
      writeFileSync(join(dest, 'identity-lock.json'), JSON.stringify({
        source: 'DX04L/shared-engines auth/identity', revision, dataSha256: dataSha(reg.data),
        note: 'Generated by sync.mjs. Edit people.json in shared-engines, then re-run sync.mjs write --vendor here.'
      }, null, 2) + '\n');
    }
  }
  const lockPath = join(HERE, 'identity-lock.json');
  if (reg.source === 'people.v1.js' && existsSync(lockPath)) {
    const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
    if (lock.dataSha256 !== dataSha(reg.data)) drift.push(relative(repo, lockPath) + ': vendored people.v1.js does not match identity-lock.json');
  }
  for (const file of walk(repo)) {
    const text = readFileSync(file, 'utf8');
    if (!text.includes(OPEN)) continue;
    const res = transform(text, reg.data);
    markers += res.found.length;
    const rel = relative(repo, file);
    for (const f of res.found) if (f.changed) drift.push(rel + ': ' + f.kind);
    if (mode === 'write' && res.text !== text) { writeFileSync(file, res.text); touched.push(rel); }
  }
  if (mode === 'write') log(`identity sync: ${markers} markers, ${touched.length} files rewritten${touched.length ? '\n  ' + touched.join('\n  ') : ''}`);
  else if (drift.length) log('identity drift (run sync.mjs write):\n  ' + drift.join('\n  '));
  else log(`identity check: ${markers} markers match the registry (${reg.source})`);
  return { markers, drift, touched };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, ...rest] = process.argv.slice(2);
  const opt = n => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : undefined; };
  if (!['check', 'write'].includes(mode)) { console.error('usage: sync.mjs check|write [--repo DIR] [--vendor DIR]'); process.exit(2); }
  try {
    const r = run(mode, resolve(opt('--repo') || process.cwd()), { vendor: opt('--vendor') });
    if (mode === 'check' && (r.drift.length || !r.markers)) process.exit(1);
  } catch (e) { console.error(e.message); process.exit(1); }
}
