#!/usr/bin/env node
// Browser verification of the single-file offline copy, built on tools/probe.mjs.
//
// Usage: node tools/check-offline.mjs [file]
//   Default file: .dumps/offline/TreeFellas-preview.html (build it with node tools/build-offline.mjs).
//
// Runs the static checks again on the file on disk, then opens it from file:// in fresh
// headless Chrome windows: the home page, the whole quote flow through to the WhatsApp preview
// at phone and laptop width, an in-page link from the quote page, the done screen, a run with
// browser storage blocked, and a run with script execution switched off.
//
// Exit code: 0 when every scenario passes, 1 when any fails, 2 when the file is missing.
// Node built-ins plus ./probe.mjs and ./build-offline.mjs only.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { probe } from './probe.mjs';
import { checkOutput } from './build-offline.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_FILE = path.join(REPO_ROOT, '.dumps', 'offline', 'TreeFellas-preview.html');
const SIZES = [
  [360, 640],
  [1280, 800],
];
const CONCURRENCY = 3;
const RETRY_PATTERN = /timed out|ERR_|connection closed|DevTools|images not loaded/;

// ---------------------------------------------------------------- in-page checks
const HOME_CHECK = `(async () => {
  const problems = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const h1 = document.querySelector('[data-section=hero] h1');
  if (!h1 || !h1.textContent.trim()) problems.push('hero heading is empty');
  const imgs = Array.from(document.querySelectorAll('img.photo')).filter((im) => !im.closest('dialog'));
  if (imgs.length !== 8) problems.push('expected 8 photos, found ' + imgs.length);
  for (const im of imgs) {
    im.scrollIntoView({ block: 'center', behavior: 'instant' });
    await sleep(60);
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
  await sleep(500);
  for (let i = 0; i < 100; i++) {
    if (!imgs.some((im) => !im.complete)) break;
    await sleep(100);
  }
  for (const im of imgs) {
    const src = im.getAttribute('src') || '';
    if (src.indexOf('data:image/jpeg') !== 0) problems.push('photo src is not an inline jpeg: ' + src.slice(0, 30));
    if (!im.complete || !(im.naturalWidth > 0)) problems.push('images not loaded: ' + (im.getAttribute('alt') || src.slice(0, 20)));
  }
  await document.fonts.ready;
  const loaded = Array.from(document.fonts).filter((f) => f.status === 'loaded').length;
  if (loaded < 2) problems.push('only ' + loaded + ' web font(s) loaded');
  const tiles = document.querySelectorAll('.gallery-grid > [data-list-item]').length;
  if (tiles !== 6) problems.push('gallery has ' + tiles + ' tiles');
  const phones = document.querySelectorAll('symbol#i-phone').length;
  if (phones !== 1) problems.push('icon sprite count is ' + phones);
  const note = document.querySelector('.tf-offline-note');
  if (note && getComputedStyle(note).display !== 'none') problems.push('the no-script note is showing');
  if ((document.body.innerText || '').indexOf('069 977 0922') === -1) problems.push('phone number text not found');
  if (document.documentElement.scrollWidth > innerWidth) {
    problems.push('horizontal scroll (' + document.documentElement.scrollWidth + ' > ' + innerWidth + ')');
  }
  return problems;
})()`;

const NO_JS_CHECK = `(() => {
  const problems = [];
  const sized = (sel, label) => {
    const el = document.querySelector(sel);
    if (!el || !el.textContent.trim()) { problems.push(label + ' has no text'); return; }
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) problems.push(label + ' has no size');
  };
  sized('.site-header .wordmark__name', 'header wordmark');
  sized('[data-section=hero] h1', 'hero heading');
  const img = document.querySelector('[data-section=hero] img');
  if (!img || !img.complete || !(img.naturalWidth > 0)) problems.push('hero photo not shown');
  const card = document.querySelector('.services-grid .card__title');
  if (!card || !card.textContent.trim()) problems.push('no service cards');
  const text = document.body.innerText || '';
  if (text.indexOf('069 977 0922') === -1) problems.push('phone number text not found');
  if (text.indexOf('{') !== -1) problems.push('raw { token in visible text');
  const note = document.querySelector('.tf-offline-note');
  if (!note || getComputedStyle(note).display === 'none') problems.push('the note is not showing');
  else if (note.textContent.indexOf('Chrome') === -1) problems.push('the note does not mention Chrome');
  if (!document.querySelector('symbol#i-phone')) problems.push('icon sprite missing');
  if (document.documentElement.scrollWidth > innerWidth) {
    problems.push('horizontal scroll (' + document.documentElement.scrollWidth + ' > ' + innerWidth + ')');
  }
  return problems;
})()`;

const WHATSAPP_READY =
  "(function () { var s = document.querySelector('[data-step=\"whatsapp\"]'); return !!s && !s.hidden; })()";
const LOOK_B = "document.documentElement.getAttribute('data-look') === 'b'";

// ---------------------------------------------------------------- steps
const st = (type, arg, arg2) => ({ type, arg, arg2 });

// From the home page: Look B, then open the quote page through the hero link.
const GO_TO_QUOTE = [
  st('click', '[data-set-look="b"]'),
  st('expect', LOOK_B),
  st('click', '[data-section="hero"] a[href="#!quote"]'),
  st('wait-for', "!!document.getElementById('quote-form')"),
  st('expect', LOOK_B),
  st('expect', "location.hash === '#!quote'"),
];

const FILL_AND_SEND = [
  st('type', '#f-name', 'Thabo Mokoena'),
  st('type', '#f-number', '082 555 1234'),
  st('type', '#f-suburb', 'Randburg'),
  st('click', "#quote-form input[value='Tree felling']"),
  st('type', '#f-job', 'Two tall gum trees next to the boundary wall.'),
  st('click', '#quote-form [type=submit]'),
  st('wait-for', WHATSAPP_READY),
  st('expect', "document.querySelector('.bubble').textContent.indexOf('Thabo') !== -1"),
  st('expect', "location.hash === '#!sent?step=whatsapp'"),
];

const EMPTY_SUBMIT = [
  st('click', '#quote-form [type=submit]'),
  st('expect', "!document.getElementById('err-name').hidden && document.activeElement.id === 'f-name'"),
];

function scenarios(fileUrl) {
  const list = [];
  const add = (name, w, h, options, steps, evalCheck) =>
    list.push({ name, w, h, options: { width: w, height: h, ...options }, url: fileUrl.url, steps, evalCheck });
  const at = (url) => (fileUrl.url = url);

  for (const [w, h] of SIZES) {
    at(fileUrl.base);
    add('home', w, h, {}, [
      st('eval', HOME_CHECK),
      st('click', '[data-set-look="b"]'),
      st('expect', LOOK_B),
    ], true);
  }
  for (const [w, h] of SIZES) {
    at(fileUrl.base);
    add('quote flow', w, h, {}, [
      ...GO_TO_QUOTE,
      ...EMPTY_SUBMIT,
      ...FILL_AND_SEND,
      st('click', 'header a.wordmark'),
      st('wait-for', "!!document.querySelector('[data-section=hero] h1') && !document.getElementById('quote-form')"),
      st('expect', LOOK_B),
    ]);
  }
  at(fileUrl.base + '#!quote');
  add('anchor from quote page', 1280, 800, {}, [
    st('wait-for', "!!document.getElementById('quote-form')"),
    st('click', '.site-nav a[href="#services"]'),
    st(
      'wait-for',
      "(function () { var s = document.getElementById('services'); if (!s || !document.querySelector('[data-section=hero]')) return false; var t = s.getBoundingClientRect().top; return t > -10 && t < innerHeight / 2; })()"
    ),
  ]);
  at(fileUrl.base + '#!sent?step=done');
  add('done step', 360, 640, {}, [
    st('wait-for', "(function () { var s = document.querySelector('[data-step=\"done\"]'); return !!s && !s.hidden; })()"),
    st('expect', "document.querySelector('[data-step=\"done\"] h1').textContent.trim().length > 0"),
  ]);
  at(fileUrl.base);
  add('blocked storage', 360, 640, { blockStorage: true }, [
    ...GO_TO_QUOTE,
    ...FILL_AND_SEND,
  ]);
  for (const [w, h] of SIZES) {
    at(fileUrl.base);
    add('no JavaScript', w, h, { noJs: true }, [
      st('wait', '600'),
      st('eval', NO_JS_CHECK),
    ], true);
  }
  return list;
}

// ---------------------------------------------------------------- run
function evalValue(res) {
  const line = res.lines.find((l) => l.startsWith('eval: '));
  if (!line) return undefined;
  return JSON.parse(line.slice('eval: '.length));
}

async function runScenario(sc) {
  const res = await probe(sc.url, sc.options, sc.steps);
  const problems = [];
  if (!res.ok) {
    const fail = res.lines.filter((l) => !/^(ok|eval|note):/.test(l));
    problems.push(...(fail.length ? fail : ['probe exited ' + res.code]));
  }
  if (sc.evalCheck) {
    const value = evalValue(res);
    if (Array.isArray(value)) problems.push(...value);
    else if (res.ok) problems.push('no result from the page');
  }
  return problems;
}

async function main() {
  const file = path.resolve(process.argv[2] || DEFAULT_FILE);
  if (!fs.existsSync(file)) {
    console.error(`check-offline: ${file} is missing: run node tools/build-offline.mjs first`);
    process.exit(2);
  }
  const text = fs.readFileSync(file, 'utf8');
  const bytes = Buffer.byteLength(text, 'utf8');
  console.log(`check-offline: ${file} (${bytes} bytes, ${(bytes / 1000000).toFixed(2)} MB)`);

  const results = [];
  const staticProblems = checkOutput(text);
  results.push({ tag: 'static checks', problems: staticProblems });
  console.log(staticProblems.length ? `FAIL static checks: ${staticProblems.join(' | ')}` : 'ok   static checks');

  const base = pathToFileURL(file).href;
  const list = scenarios({ base, url: base });
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= list.length) return;
      const sc = list[i];
      let problems = await runScenario(sc);
      // A slow start is not a site fault: run a scenario again once when the only trouble was a timeout.
      if (problems.length && problems.every((p) => RETRY_PATTERN.test(p))) problems = await runScenario(sc);
      const tag = `${sc.name} ${sc.w}x${sc.h}`;
      results.push({ tag, problems });
      console.log(problems.length ? `FAIL ${tag}: ${problems.join(' | ')}` : `ok   ${tag}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const failed = results.filter((r) => r.problems.length).length;
  console.log(`check-offline: ${results.length - failed} of ${results.length} scenarios ok`);
  process.exit(failed ? 1 : 0);
}

main();
