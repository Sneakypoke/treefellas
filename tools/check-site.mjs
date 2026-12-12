#!/usr/bin/env node
// Pre-publish static gate for the TreeFellas site. Node built-ins only.
// Usage: node tools/check-site.mjs [--root <dir>]
// Prints "FAIL <rule>: <file>:<line> <detail>" per problem and exits 1 if any,
// otherwise prints "check-site: OK (<n> files)" and exits 0.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const rootIdx = args.indexOf('--root');
const root = path.resolve(rootIdx >= 0 ? args[rootIdx + 1] : path.join(here, '..'));

const problems = [];
function fail(rule, file, line, detail) {
  problems.push(`FAIL ${rule}: ${file}:${line || 0} ${detail}`);
}

function listFiles(dir, exts) {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full)
    .filter((f) => exts.some((e) => f.endsWith(e)) && fs.statSync(path.join(full, f)).isFile())
    .map((f) => (dir ? path.join(dir, f) : f));
}

const htmlFiles = listFiles('', ['.html']);
const cssFiles = listFiles('css', ['.css']);
const jsFiles = listFiles('js', ['.js']);
const otherFiles = ['robots.txt', 'favicon.svg', 'CREDITS.txt'].filter((f) => fs.existsSync(path.join(root, f)));
const siteFiles = [...htmlFiles, ...cssFiles, ...jsFiles, ...otherFiles];

const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;

function scan(rule, files, regex, detail) {
  for (const f of files) {
    const text = read(f);
    const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g');
    let m;
    while ((m = re.exec(text))) {
      fail(rule, f, lineOf(text, m.index), `${detail}: ${JSON.stringify(m[0])}`);
      if (m[0].length === 0) re.lastIndex++;
    }
  }
}

// R1 no em dash (site files plus README, tools, tests)
{
  const extra = [];
  if (fs.existsSync(path.join(root, 'README.md'))) extra.push('README.md');
  extra.push(...listFiles('tools', ['.mjs']), ...listFiles('tests', ['.mjs']));
  scan('R1', [...siteFiles, ...extra], /\u2014/, 'em dash found');
}

// R2 no live contact links (D-14)
{
  const files = [...htmlFiles, ...jsFiles, ...cssFiles];
  scan('R2', files, /\b(?:tel|sms|mailto|whatsapp):/i, 'live contact scheme');
  scan('R2', files, /wa\.me|api\.whatsapp\.com|web\.whatsapp\.com|whatsapp:\/\//i, 'WhatsApp link');
}

// R3 noindex and robots.txt (D-03)
for (const f of htmlFiles) {
  const t = read(f);
  if (!/<meta charset="utf-8">/i.test(t)) fail('R3', f, 1, 'missing <meta charset="utf-8">');
  if (!/<html lang="en-ZA"/.test(t)) fail('R3', f, 1, 'missing <html lang="en-ZA"');
  const m = /<meta\s+name="robots"\s+content="([^"]*)"\s*>/i.exec(t);
  if (!m) fail('R3', f, 1, 'missing robots meta');
  else if (m[1] !== 'noindex, nofollow') fail('R3', f, lineOf(t, m.index), `robots meta is "${m[1]}", expected "noindex, nofollow"`);
}
if (!fs.existsSync(path.join(root, 'robots.txt'))) {
  fail('R3', 'robots.txt', 0, 'robots.txt is missing');
} else {
  const lines = read('robots.txt').split(/\r?\n/).map((l) => l.trim());
  if (!lines.includes('User-agent: *')) fail('R3', 'robots.txt', 1, 'missing "User-agent: *"');
  if (!lines.includes('Disallow: /')) fail('R3', 'robots.txt', 1, 'missing "Disallow: /"');
}

// Load SITE for R4, R5, R9, R10, R12
let SITE = null;
if (jsFiles.includes(path.join('js', 'content.js'))) {
  try {
    const sandbox = { window: {} };
    vm.runInNewContext(read(path.join('js', 'content.js')), sandbox, { timeout: 2000 });
    SITE = sandbox.window.SITE;
  } catch (e) {
    fail('R4', 'js/content.js', 0, `cannot load: ${e.message}`);
  }
} else {
  fail('R4', 'js/content.js', 0, 'file is missing');
}

function resolvePath(obj, p) {
  let cur = obj;
  for (const part of p.split('.')) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

// R4 bindings resolve to non-empty strings
if (SITE) {
  for (const f of htmlFiles) {
    const t = read(f);
    // Find list templates: element with data-list="path" ... <template> ... </template>
    const templateRanges = [];
    const tplRe = /<template\b[^>]*>([\s\S]*?)<\/template>/gi;
    let tm;
    while ((tm = tplRe.exec(t))) {
      const before = t.slice(0, tm.index);
      const listMatches = [...before.matchAll(/data-list="([^"]+)"/g)];
      const list = listMatches.length ? listMatches[listMatches.length - 1][1] : null;
      templateRanges.push({ start: tm.index, end: tm.index + tm[0].length, list });
    }
    const inTemplate = (idx) => templateRanges.find((r) => idx >= r.start && idx < r.end);

    const checkPath = (p, idx, kind) => {
      let target = p;
      let ctx = SITE;
      const tpl = inTemplate(idx);
      if (p.startsWith('.')) {
        if (!tpl || !tpl.list) { fail('R4', f, lineOf(t, idx), `${kind} "${p}" starts with "." outside a list template`); return; }
        const arr = resolvePath(SITE, tpl.list);
        if (!Array.isArray(arr) || arr.length === 0) { fail('R4', f, lineOf(t, idx), `data-list "${tpl.list}" is not a non-empty array`); return; }
        ctx = arr[0];
        target = p.slice(1);
      }
      const v = target === '' ? ctx : resolvePath(ctx, target);
      if (typeof v !== 'string' || v.trim() === '') fail('R4', f, lineOf(t, idx), `${kind} "${p}" does not resolve to a non-empty string`);
    };

    for (const m of t.matchAll(/data-bind="([^"]*)"/g)) checkPath(m[1], m.index, 'data-bind');
    for (const m of t.matchAll(/data-bind-attr="([^"]*)"/g)) {
      for (const pair of m[1].split(';')) {
        if (!pair.trim()) continue;
        const i = pair.indexOf(':');
        if (i < 0) { fail('R4', f, lineOf(t, m.index), `data-bind-attr pair "${pair}" has no colon`); continue; }
        checkPath(pair.slice(i + 1).trim(), m.index, 'data-bind-attr');
      }
    }
    for (const m of t.matchAll(/data-list="([^"]*)"/g)) {
      const arr = resolvePath(SITE, m[1]);
      if (!Array.isArray(arr) || arr.length === 0) fail('R4', f, lineOf(t, m.index), `data-list "${m[1]}" is not a non-empty array`);
    }
  }
}

// Collect every string in SITE
function allStrings(v, out = [], p = 'SITE') {
  if (typeof v === 'string') out.push([p, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => allStrings(x, out, `${p}[${i}]`));
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) allStrings(v[k], out, `${p}.${k}`);
  return out;
}
const siteStrings = SITE ? allStrings(SITE) : [];

// R5 tokens
{
  const allowed = new Set(['name', 'phone', 'phoneIntl', 'visitor', 'firstName', 'number', 'suburb', 'services', 'description', 'n']);
  for (const [p, s] of siteStrings) {
    for (const m of s.matchAll(/\{([^{}]*)\}/g)) {
      if (!allowed.has(m[1])) fail('R5', 'js/content.js', 0, `${p} uses unknown token {${m[1]}}`);
    }
  }
}

// R6 offline only
{
  const files = [...htmlFiles, ...jsFiles, ...cssFiles];
  for (const f of files) {
    const text = read(f);
    for (const m of text.matchAll(/https?:\/\/[^\s"'<>)]*/gi)) {
      if (/^http:\/\/www\.w3\.org\//i.test(m[0])) continue;
      fail('R6', f, lineOf(text, m.index), `external URL: ${m[0]}`);
    }
  }
  scan('R6', files, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|\bWebSocket\b|\bEventSource\b|\bimport\s*\(/, 'network API');
  scan('R6', htmlFiles, /<script\b[^>]*\btype\s*=\s*["']?module/i, 'module script');
  scan('R6', htmlFiles, /<iframe/i, 'iframe');
  scan('R6', htmlFiles, /<form\b[^>]*\baction\s*=/i, 'form action');
  for (const f of htmlFiles) {
    const t = read(f);
    for (const m of t.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']*)["']/gi)) {
      if (/^([a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(m[1])) fail('R6', f, lineOf(t, m.index), `script src is not relative: ${m[1]}`);
    }
    for (const m of t.matchAll(/<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*>/gi)) {
      const h = /\bhref\s*=\s*["']([^"']*)["']/i.exec(m[0]);
      if (h && /^([a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(h[1])) fail('R6', f, lineOf(t, m.index), `stylesheet href is not relative: ${h[1]}`);
    }
  }
}

// R7 references resolve
{
  const skip = (u) => !u || u.startsWith('#') || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
  const clean = (u) => u.split('#')[0].split('?')[0];
  for (const f of htmlFiles) {
    const t = read(f);
    for (const m of t.matchAll(/\b(?:src|href)\s*=\s*"([^"]*)"/gi)) {
      if (skip(m[1])) continue;
      const target = clean(m[1]);
      if (!target) continue;
      if (!fs.existsSync(path.join(root, path.dirname(f), target))) fail('R7', f, lineOf(t, m.index), `missing file: ${m[1]}`);
    }
  }
  for (const f of cssFiles) {
    const t = read(f);
    for (const m of t.matchAll(/url\(\s*["']?([^"')]*)["']?\s*\)/gi)) {
      if (skip(m[1]) || m[1].startsWith('data:')) continue;
      const target = clean(m[1]);
      if (!target) continue;
      if (!fs.existsSync(path.join(root, path.dirname(f), target))) fail('R7', f, lineOf(t, m.index), `missing file: ${m[1]}`);
    }
  }
}

// R8 images
for (const f of htmlFiles) {
  const t = read(f);
  for (const m of t.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const line = lineOf(t, m.index);
    if (!/\bwidth\s*=/.test(tag) || !/\bheight\s*=/.test(tag)) fail('R8', f, line, '<img> needs width and height');
    const alt = /\balt\s*=\s*"([^"]*)"/.exec(tag);
    const viaBind = /data-bind-attr="[^"]*\balt:/.test(tag);
    if (!viaBind && (!alt || alt[1].trim() === '')) fail('R8', f, line, '<img> needs non-empty alt');
  }
}

// R9 wording
{
  const files = [...htmlFiles, ...(jsFiles.includes(path.join('js', 'content.js')) ? [path.join('js', 'content.js')] : [])];
  scan('R9', files, /mockup|draft|lorem/i, 'banned word');
}

// R10 claims and prices
for (const [p, s] of siteStrings) {
  const rules = [
    [/\bR\s?\d/, 'Rand amount'],
    [/insur|guarantee|certified|accredited|licensed/i, 'claim word'],
    [/years of experience|years in business/i, 'experience claim'],
    [/24\/7|same day/i, 'availability claim'],
    [/within\s+\d+\s+(?:minutes?|hours?)/i, 'response time claim']
  ];
  for (const [re, label] of rules) {
    const m = re.exec(s);
    if (m) fail('R10', 'js/content.js', 0, `${p} has ${label}: ${JSON.stringify(m[0])}`);
  }
}

// R11 publish set
{
  const bad = (p) => /^(\.planning|\.claude|\.dumps)\//.test(p) || /(^|\/)\.env(\.|$)/.test(p) || /\.heic$/i.test(p);
  let files = null;
  try {
    const inside = execFileSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    if (fs.realpathSync(inside) === fs.realpathSync(root)) {
      files = execFileSync('git', ['-C', root, 'ls-files'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n').filter(Boolean);
    }
  } catch (e) { /* not a git work tree */ }
  if (!files) {
    files = [];
    const walk = (d) => {
      for (const ent of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
        const rel = d ? `${d}/${ent.name}` : ent.name;
        if (ent.isDirectory()) walk(rel); else files.push(rel);
      }
    };
    walk('');
  }
  for (const p of files) if (bad(p)) fail('R11', p, 0, 'must not be in the published set');
}

// R12 fixed facts
if (SITE) {
  if (!SITE.phone || SITE.phone.display !== '069 977 0922') fail('R12', 'js/content.js', 0, 'phone.display must be "069 977 0922"');
  if (!SITE.phone || SITE.phone.intl !== '+27 69 977 0922') fail('R12', 'js/content.js', 0, 'phone.intl must be "+27 69 977 0922"');
  const names = ['TreeFellas', "Albie's Tree Felling", 'Palm & Lawn Co.'];
  if (!Array.isArray(SITE.names) || SITE.names.join('|') !== names.join('|')) fail('R12', 'js/content.js', 0, 'names must be exactly the three agreed names in order');
}

// R13 credits
{
  const imgDir = path.join(root, 'assets', 'img');
  if (fs.existsSync(imgDir)) {
    const credits = fs.existsSync(path.join(root, 'CREDITS.txt')) ? read('CREDITS.txt') : '';
    for (const f of fs.readdirSync(imgDir).filter((n) => /\.jpg$/i.test(n))) {
      if (!credits.includes(f)) fail('R13', `assets/img/${f}`, 0, 'not named in CREDITS.txt');
    }
  }
}

if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(`check-site: OK (${siteFiles.length} files)`);
