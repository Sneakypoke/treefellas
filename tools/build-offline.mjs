#!/usr/bin/env node
// Builds ONE self-contained HTML file from the committed site: every page, the CSS, the
// scripts, the fonts and the photos are inside it, so it opens from a phone with no internet.
//
// Usage: node tools/build-offline.mjs [--out file.html]
//   Default output: <repo>/.dumps/offline/TreeFellas-preview.html (ignored by git).
//   --out must end in .html, and inside the repo it must sit under .dumps/.
//
// Exit code: 0 built, 1 build problem (nothing written), 2 bad usage.
// Node built-ins plus ./probe.mjs only. The site files are only ever read, never edited:
// every change is made to in-memory copies, and each rewrite asserts its exact count.
//
// How the one file works:
//   Pages: home is pre-rendered by headless Chrome and sits in the body; the quote and result
//     pages are inert templates. A tiny hash router (#!home, #!quote, #!sent?step=done) picks
//     the page on load and reloads the document on every page change, so each page gets one
//     fresh run of the unmodified page scripts, exactly like the multi-page site.
//   Without JavaScript the pre-rendered home page still reads correctly.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { probe } from './probe.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUT = path.join(REPO_ROOT, '.dumps', 'offline', 'TreeFellas-preview.html');
const MAX_BYTES = 3000000;

// Shown only when scripts are off (an iPhone preview, for example). The words live here.
export const NO_JS_NOTE =
  'Offline copy of the website preview. If the buttons do nothing, open this file in Chrome or Safari (or use the link in the WhatsApp message) to try the look switch and the quote form.';

class BuildError extends Error {}

// ---------------------------------------------------------------- inputs (allowlist only)
const ALLOWED = new Set([
  'index.html', 'quote.html', 'sent.html',
  'css/looks.css', 'css/base.css',
  'js/content.js', 'js/icons.js', 'js/app.js', 'js/quote.js',
  'favicon.svg',
]);
const ALLOWED_DIRS = [
  { dir: 'assets/fonts', ext: '.woff2' },
  { dir: 'assets/img', ext: '.jpg' },
];

function allowedInput(rel) {
  if (ALLOWED.has(rel)) return true;
  return ALLOWED_DIRS.some((d) => path.posix.dirname(rel) === d.dir && rel.endsWith(d.ext) && path.posix.basename(rel) === rel.slice(d.dir.length + 1));
}

function readInput(rel, encoding) {
  if (!allowedInput(rel)) throw new BuildError(`refusing to read ${rel}: not on the allowlist of published site files`);
  const full = path.join(REPO_ROOT, rel);
  if (!fs.existsSync(full)) throw new BuildError(`missing input file: ${rel}`);
  return fs.readFileSync(full, encoding);
}

// ---------------------------------------------------------------- helpers
// Resolve symlinks for the nearest existing ancestor so path comparisons are honest.
function realish(p) {
  let cur = path.resolve(p);
  const rest = [];
  while (!fs.existsSync(cur)) {
    rest.unshift(path.basename(cur));
    const up = path.dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return path.join(fs.realpathSync(cur), ...rest);
}

function checkOutPath(out) {
  if (!out.endsWith('.html')) return 'the output file must end in .html';
  const root = realish(REPO_ROOT);
  const target = realish(out);
  const inside = target === root || target.startsWith(root + path.sep);
  if (inside && !target.startsWith(path.join(root, '.dumps') + path.sep)) {
    return 'inside the repo the output file must sit under .dumps/';
  }
  return null;
}

// Replace every occurrence of `from` (a plain string) with `to`, asserting the exact count.
function replaceExact(text, from, to, count, where) {
  const parts = text.split(from);
  const found = parts.length - 1;
  if (found !== count) {
    throw new BuildError(`${where}: expected ${count} occurrence(s) of ${JSON.stringify(from)}, found ${found}`);
  }
  return parts.join(to);
}

const b64 = (buf) => Buffer.from(buf).toString('base64');

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Inlined code must not be able to close its own element or open a comment (T-aah-03).
function assertInlineSafe(text, where) {
  if (/<\/script/i.test(text)) throw new BuildError(`${where}: contains a closing script tag`);
  if (/<\/style/i.test(text)) throw new BuildError(`${where}: contains a closing style tag`);
  if (/<!--/.test(text)) throw new BuildError(`${where}: contains an HTML comment opener`);
}

// Page addresses: index.html -> #!home, quote.html -> #!quote, sent.html?x -> #!sent?x.
function rewriteLinks(html) {
  let out = html;
  out = out.replace(/href="index\.html#([^"]*)"/g, (m, id) => `href="#${id}"`);
  out = out.split('href="index.html"').join('href="#!home"');
  out = out.split('href="quote.html"').join('href="#!quote"');
  out = out.replace(/href="sent\.html\?([^"]*)"/g, (m, q) => `href="#!sent?${q}"`);
  return out;
}

// ---------------------------------------------------------------- pre-render home (Design C)
const PRERENDER_EVAL = `(() => {
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script').forEach((s) => s.remove());
  const first = clone.firstElementChild;
  const sprite = !!(first && first.tagName.toLowerCase() === 'svg' && first.querySelector('symbol'));
  if (sprite) first.setAttribute('data-offline-sprite', '');
  clone.querySelectorAll('[data-guarded]').forEach((e) => e.removeAttribute('data-guarded'));
  clone.querySelectorAll('[aria-current]').forEach((e) => e.removeAttribute('aria-current'));
  const desc = document.querySelector('meta[name=description]');
  return {
    title: document.title,
    description: desc ? desc.getAttribute('content') : '',
    look: document.documentElement.getAttribute('data-look'),
    broken: document.querySelectorAll('.is-broken').length,
    sprite,
    body: clone.innerHTML
  };
})()`;

function evalValue(res) {
  const line = res.lines.find((l) => l.startsWith('eval: '));
  if (!line) return undefined;
  return JSON.parse(line.slice('eval: '.length));
}

async function prerenderHome() {
  const url = pathToFileURL(path.join(REPO_ROOT, 'index.html')).href;
  const res = await probe(url, { width: 390, height: 844 }, [
    { type: 'wait-for', arg: "document.querySelectorAll('.gallery-grid > [data-list-item]').length > 0" },
    { type: 'wait', arg: '300' },
    { type: 'eval', arg: PRERENDER_EVAL },
  ]);
  if (res.code !== 0) {
    const why = res.lines.filter((l) => !/^(ok|eval|note):/.test(l));
    throw new BuildError(`pre-render of index.html failed (probe code ${res.code}): ${why.join(' | ')}`);
  }
  const v = evalValue(res);
  if (!v || typeof v.body !== 'string') throw new BuildError('pre-render returned no body');
  if (!v.sprite) throw new BuildError('pre-render: the icon sprite was not the first element of the body');
  if (v.broken > 0) throw new BuildError(`pre-render: ${v.broken} photo frame(s) are broken`);
  if (v.look !== 'a') throw new BuildError(`pre-render: expected look "a", got ${JSON.stringify(v.look)}`);
  if (!v.body.includes('data-section="hero"')) throw new BuildError('pre-render: body has no hero section');
  return v;
}

// ---------------------------------------------------------------- the two other pages
const PAGE_SCRIPT_TAGS = ['content', 'icons', 'app', 'quote'].map((n) => `<script src="js/${n}.js"></script>`);

function pageParts(file) {
  const html = readInput(file, 'utf8');
  const bodyM = /<body>([\s\S]*)<\/body>/.exec(html);
  if (!bodyM) throw new BuildError(`${file}: no body element`);
  let body = bodyM[1];
  for (const tag of PAGE_SCRIPT_TAGS) body = body.split(tag + '\n').join('').split(tag).join('');
  if (/<script/i.test(body)) throw new BuildError(`${file}: has a script tag other than the four site scripts`);
  const titleM = /<title data-bind="([^"]+)">/.exec(html);
  if (!titleM) throw new BuildError(`${file}: no title with a data-bind key`);
  return { body: rewriteLinks(body).trim(), titleKey: titleM[1] };
}

// ---------------------------------------------------------------- runtime scripts (ES5, like the site)
const BOOTSTRAP = `(function () {
  var PAGES = { home: 1, quote: 1, sent: 1 };
  var TITLES = __TITLES__;
  var has = Object.prototype.hasOwnProperty;
  try {
    document.documentElement.classList.add('tf-js');
  } catch (e) {}
  try {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  } catch (e) {}

  // Storage fallback: some phones refuse localStorage and sessionStorage for a file opened from
  // another app. Only then, keep the demo state in window.name, which survives page reloads in
  // the same tab. Real storage is never replaced.
  (function () {
    var PREFIX = 'tf-offline:';
    var data = null;
    function works(name) {
      try {
        var s = window[name];
        s.setItem('tf-offline-test', '1');
        s.removeItem('tf-offline-test');
        return true;
      } catch (e) {
        return false;
      }
    }
    function load() {
      var out = {};
      try {
        var n = String(window.name || '');
        if (n.indexOf(PREFIX) === 0) {
          var parsed = JSON.parse(n.slice(PREFIX.length));
          if (parsed && typeof parsed === 'object') {
            for (var k in parsed) {
              if (has.call(parsed, k) && typeof parsed[k] === 'string') out[k] = parsed[k];
            }
          }
        }
      } catch (e) {}
      return out;
    }
    function save() {
      try {
        window.name = PREFIX + JSON.stringify(data);
      } catch (e) {}
    }
    function makeStore() {
      var store = {
        getItem: function (key) {
          key = String(key);
          return has.call(data, key) ? data[key] : null;
        },
        setItem: function (key, value) {
          data[String(key)] = String(value);
          save();
        },
        removeItem: function (key) {
          delete data[String(key)];
          save();
        },
        clear: function () {
          data = {};
          save();
        },
        key: function (i) {
          var keys = Object.keys(data);
          return i >= 0 && i < keys.length ? keys[i] : null;
        }
      };
      Object.defineProperty(store, 'length', {
        get: function () {
          return Object.keys(data).length;
        }
      });
      return store;
    }
    var names = ['localStorage', 'sessionStorage'];
    var broken = [];
    for (var i = 0; i < names.length; i++) {
      if (!works(names[i])) broken.push(names[i]);
    }
    if (!broken.length) return;
    data = load();
    var shim = makeStore();
    for (var j = 0; j < broken.length; j++) {
      try {
        Object.defineProperty(window, broken[j], {
          configurable: true,
          get: function () {
            return shim;
          }
        });
      } catch (e) {}
    }
  })();

  // Page addresses live in the fragment: #!home, #!quote, #!sent?step=done. A plain fragment
  // such as #services is an ordinary in-page anchor on the home page.
  function parse(hash) {
    var h = String(hash || '');
    if (h.charAt(0) === '#') h = h.slice(1);
    var out = { page: 'home', search: '', anchor: '' };
    if (h.charAt(0) === '!') {
      var rest = h.slice(1);
      var q = rest.indexOf('?');
      var key = q < 0 ? rest : rest.slice(0, q);
      if (has.call(PAGES, key)) {
        out.page = key;
        out.search = q < 0 ? '' : rest.slice(q);
      }
    } else if (h) {
      out.anchor = h;
    }
    return out;
  }

  var now = parse(window.location.hash);
  window.TFOffline = { page: now.page, search: now.search, anchor: now.anchor, titles: TITLES };

  function reload() {
    window.location.reload();
  }

  window.addEventListener('hashchange', function () {
    var h = window.location.hash;
    if (h.charAt(1) === '!') {
      reload();
      return;
    }
    if (h.length > 1) {
      var id = h.slice(1);
      try { id = decodeURIComponent(id); } catch (e) {}
      if (document.getElementById(id)) return;
      reload();
      return;
    }
    if (window.TFOffline.page !== 'home') reload();
  });

  // A link to the page address we are already on fires no hashchange, so reload directly.
  document.addEventListener('click', function (e) {
    var t = e.target;
    var a = t && t.closest ? t.closest('a[href^="#!"]') : null;
    if (a && a.getAttribute('href') === window.location.hash) {
      e.preventDefault();
      reload();
    }
  });

  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted && parse(window.location.hash).page !== window.TFOffline.page) reload();
  });

  document.addEventListener('DOMContentLoaded', function () {
    var anchor = window.TFOffline.anchor;
    if (window.TFOffline.page !== 'home' || !anchor) return;
    var id = anchor;
    try { id = decodeURIComponent(anchor); } catch (e) {}
    var el = document.getElementById(id);
    if (!el) return;
    try {
      el.scrollIntoView({ behavior: 'instant', block: 'start' });
    } catch (e) {
      el.scrollIntoView();
    }
  });
})();`;

const PAGE_RUNTIME = `(function () {
  // One copy of each photo: re-rendered gallery tiles and the lightbox reuse the pre-rendered data URIs.
  var map = {};
  var has = Object.prototype.hasOwnProperty;
  var imgs = document.querySelectorAll('img[data-asset]');
  for (var i = 0; i < imgs.length; i++) {
    var key = imgs[i].getAttribute('data-asset');
    var src = imgs[i].getAttribute('src');
    if (key && src && src.indexOf('data:') === 0) map[key] = src;
  }
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    for (var k in node) {
      if (!has.call(node, k)) continue;
      var v = node[k];
      if (typeof v === 'string') {
        if (has.call(map, v)) node[k] = map[v];
      } else {
        walk(v);
      }
    }
  }
  walk(window.SITE);

  var self = document.currentScript;
  var page = window.TFOffline.page;
  var tpls = document.querySelectorAll('template[data-offline-page]');
  var sprite = document.querySelector('[data-offline-sprite]');
  var note = document.querySelector('.tf-offline-note');
  if (note && note.parentNode) note.parentNode.removeChild(note);
  if (page !== 'home') {
    var tpl = null;
    for (var j = 0; j < tpls.length; j++) {
      if (tpls[j].getAttribute('data-offline-page') === page) tpl = tpls[j];
    }
    if (tpl && self && self.parentNode) {
      var frag = tpl.content.cloneNode(true);
      while (self.previousSibling) self.parentNode.removeChild(self.previousSibling);
      self.parentNode.insertBefore(frag, self);
      var title = document.querySelector('title');
      var tkey = window.TFOffline.titles[page];
      if (title && tkey) title.setAttribute('data-bind', tkey);
    }
  } else {
    for (var n = 0; n < tpls.length; n++) tpls[n].parentNode.removeChild(tpls[n]);
    // app.js injects a fresh sprite, so drop the pre-rendered one.
    if (sprite && sprite.parentNode) sprite.parentNode.removeChild(sprite);
  }
})();`;

const OFFLINE_CSS = `
.tf-offline-note {
  margin: 0;
  padding: 12px 16px;
  background: var(--surface);
  color: var(--text);
  border-bottom: 1px solid var(--border);
  font-family: var(--font-body);
  font-size: 14px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
html.tf-js .tf-offline-note { display: none; }
`;

// ---------------------------------------------------------------- the checks (also used by check-offline)
export function checkOutput(html) {
  const problems = [];
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= MAX_BYTES) problems.push(`file is ${bytes} bytes, limit is ${MAX_BYTES}`);

  // Collapse the base64 payloads so random letters cannot trip the word checks.
  const text = html.replace(/data:[a-z0-9.+/-]+;base64,[A-Za-z0-9+/=]+/gi, 'data:');

  for (const m of text.matchAll(/https?:\/\/[^\s"'<>)]*/gi)) {
    if (/^http:\/\/www\.w3\.org\//i.test(m[0])) continue;
    problems.push(`external URL: ${m[0]}`);
  }
  if (/\u2014/.test(text)) problems.push('contains the long dash character');
  const contact = /\b(?:tel|sms|mailto|whatsapp):/i.exec(text);
  if (contact) problems.push(`live contact scheme: ${contact[0]}`);
  const wa = /wa\.me|api\.whatsapp\.com|web\.whatsapp\.com|whatsapp:\/\//i.exec(text);
  if (wa) problems.push(`WhatsApp link: ${wa[0]}`);

  for (const m of text.matchAll(/(?:^|[\s<])(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const v = m[1] !== undefined ? m[1] : m[2];
    if (!(v.startsWith('#') || v.startsWith('data:'))) problems.push(`src or href that is not # or data: ${JSON.stringify(v)}`);
  }
  if (/<script\b[^>]*\bsrc\s*=/i.test(text)) problems.push('script element with a src attribute');
  if (/<link\b[^>]*rel\s*=\s*["']?stylesheet/i.test(text)) problems.push('stylesheet link');
  for (const m of text.matchAll(/(?<![A-Za-z0-9_$.])url\(\s*["']?(?!data:)[^)]*\)/gi)) problems.push(`css url() that is not a data URI: ${m[0].slice(0, 60)}`);

  const word = /mockup|draft|lorem/i.exec(text);
  if (word) problems.push(`banned word: ${word[0]}`);

  if (!/<meta\s+name="robots"\s+content="noindex, nofollow"\s*>/i.test(text)) problems.push('robots meta is not noindex, nofollow');
  if (!/<html lang="en-ZA"/.test(text)) problems.push('missing <html lang="en-ZA"');
  for (const marker of ['data-section="hero"', 'data-offline-page="quote"', 'data-offline-page="sent"']) {
    if (!text.includes(marker)) problems.push(`missing marker ${marker}`);
  }
  return problems;
}

// ---------------------------------------------------------------- build
async function build() {
  // Inputs.
  const looksCss = readInput('css/looks.css', 'utf8');
  const baseCss = readInput('css/base.css', 'utf8');
  const contentJs = readInput('js/content.js', 'utf8');
  const iconsJs = readInput('js/icons.js', 'utf8');
  let appJs = readInput('js/app.js', 'utf8');
  let quoteJs = readInput('js/quote.js', 'utf8');
  const favicon = readInput('favicon.svg');
  const indexHtml = readInput('index.html', 'utf8');

  // Pre-rendered home body, then photos (Design E).
  const home = await prerenderHome();
  let homeBody = home.body;
  const used = new Set();
  homeBody = homeBody.replace(/src="assets\/img\/([A-Za-z0-9._-]+\.jpg)"/g, (m, name) => {
    const rel = `assets/img/${name}`;
    used.add(rel);
    return `src="data:image/jpeg;base64,${b64(readInput(rel))}" data-asset="${rel}"`;
  });
  for (const m of contentJs.matchAll(/assets\/img\/[A-Za-z0-9._-]+\.jpg/g)) {
    if (!used.has(m[0])) throw new BuildError(`js/content.js names ${m[0]} but the pre-rendered home does not show it`);
  }
  if (/(?:src|href)="assets\//.test(homeBody) || /assets\//.test(homeBody.replace(/data-asset="[^"]*"/g, ''))) {
    throw new BuildError('pre-rendered home still references assets/ outside data-asset');
  }
  homeBody = rewriteLinks(homeBody);

  // CSS with the fonts inlined.
  let css = looksCss + '\n' + baseCss;
  let fontCount = 0;
  css = css.replace(/url\(\s*'\.\.\/assets\/fonts\/([A-Za-z0-9._-]+\.woff2)'\s*\)/g, (m, name) => {
    fontCount += 1;
    return `url(data:font/woff2;base64,${b64(readInput(`assets/fonts/${name}`))})`;
  });
  if (fontCount !== 5) throw new BuildError(`css: expected 5 font urls, replaced ${fontCount}`);
  const strayUrl = /url\(\s*(?!data:)[^)]*\)/i.exec(css);
  if (strayUrl) throw new BuildError(`css: url() left that is not a data URI: ${strayUrl[0]}`);
  css += OFFLINE_CSS;

  // Quote and result pages.
  const quote = pageParts('quote.html');
  const sent = pageParts('sent.html');
  const titles = { home: 'meta.titleHome', quote: quote.titleKey, sent: sent.titleKey };
  const known = new Set(['meta.titleHome', 'meta.titleQuote', 'meta.titleSent']);
  for (const k of Object.values(titles)) if (!known.has(k)) throw new BuildError(`unexpected title key ${k}`);

  // JS copies (Design A): exact-count rewrites on the in-memory copies only.
  const SEARCH = 'window.TFOffline.search';
  appJs = replaceExact(appJs, 'window.location.search', SEARCH, 1, 'js/app.js');
  quoteJs = replaceExact(quoteJs, 'window.location.search', SEARCH, 1, 'js/quote.js');
  quoteJs = replaceExact(quoteJs, "'sent.html?step=done'", "'#!sent?step=done'", 1, 'js/quote.js');
  quoteJs = replaceExact(quoteJs, "'sent.html?step=whatsapp'", "'#!sent?step=whatsapp'", 1, 'js/quote.js');

  const prepaintM = /<script>([\s\S]*?)<\/script>/.exec(indexHtml.slice(0, indexHtml.indexOf('</head>')));
  if (!prepaintM) throw new BuildError('index.html: no inline pre-paint script in the head');
  const prepaint = replaceExact(prepaintM[1], 'location.search', SEARCH, 2, 'index.html pre-paint script');

  const bootstrap = replaceExact(BOOTSTRAP, '__TITLES__', JSON.stringify(titles), 1, 'bootstrap');

  for (const [name, code] of [
    ['bootstrap', bootstrap], ['pre-paint', prepaint], ['page runtime', PAGE_RUNTIME],
    ['js/content.js', contentJs], ['js/icons.js', iconsJs], ['js/app.js', appJs], ['js/quote.js', quoteJs],
  ]) assertInlineSafe(code, name);
  assertInlineSafe(css, 'css');

  const faviconUri = `data:image/svg+xml;base64,${b64(favicon)}`;

  const parts = [
    '<!doctype html>',
    '<html lang="en-ZA" data-look="a">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    `<meta name="description" content="${escapeHtml(home.description)}" data-bind-attr="content:meta.description">`,
    `<title data-bind="meta.titleHome">${escapeHtml(home.title)}</title>`,
    `<link rel="icon" type="image/svg+xml" href="${faviconUri}">`,
    `<script>${bootstrap}</script>`,
    `<script>${prepaint}</script>`,
    `<style>${css}</style>`,
    '</head>',
    '<body>',
    `<p class="tf-offline-note">${escapeHtml(NO_JS_NOTE)}</p>`,
    homeBody,
    `<template data-offline-page="quote">${quote.body}</template>`,
    `<template data-offline-page="sent">${sent.body}</template>`,
    `<script>${contentJs}</script>`,
    `<script>${PAGE_RUNTIME}</script>`,
    `<script>${iconsJs}</script>`,
    `<script>${appJs}</script>`,
    `<script>${quoteJs}</script>`,
    '</body>',
    '</html>',
    '',
  ];
  return parts.join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  let out = DEFAULT_OUT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') {
      if (i + 1 >= argv.length) {
        console.error('build-offline: --out needs a file path');
        process.exit(2);
      }
      out = path.resolve(argv[++i]);
    } else {
      console.error(`build-offline: unknown argument ${argv[i]}\nusage: node tools/build-offline.mjs [--out file.html]`);
      process.exit(2);
    }
  }
  const refused = checkOutPath(out);
  if (refused) {
    console.error(`build-offline: refused: ${refused} (${out})`);
    process.exit(2);
  }

  let html;
  try {
    html = await build();
  } catch (e) {
    if (e instanceof BuildError) {
      console.error(`build-offline: FAIL: ${e.message}`);
      process.exit(1);
    }
    throw e;
  }
  const problems = checkOutput(html);
  if (problems.length) {
    for (const p of problems) console.error(`build-offline: FAIL: ${p}`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  const bytes = Buffer.byteLength(html, 'utf8');
  console.log(`build-offline: wrote ${out} (${bytes} bytes, ${(bytes / 1000000).toFixed(2)} MB)`);
  console.log('build-offline: OK');
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) await main();
