#!/usr/bin/env node
// Page x look x width sweep for the mockup, built on tools/probe.mjs.
//
// Usage: node tools/sweep.mjs <baseUrl>
//   baseUrl must end with a slash, for example  file://$PWD/  or  https://sneakypoke.github.io/treefellas/
//
// Exit code: 0 when every cell passes, 1 when any cell fails, 2 on bad usage.
// Node built-ins plus ./probe.mjs only.

import { probe } from './probe.mjs';

const PAGES = [
  'index.html',
  'quote.html',
  'sent.html?step=done&route=2',
  'sent.html?step=whatsapp&route=1',
];
const LOOKS = ['a', 'b'];
const SIZES = [
  [320, 640],
  [360, 640],
  [390, 844],
  [768, 1024],
  [1280, 800],
];
const CONCURRENCY = 4;
const RETRY_PATTERN = /timed out|ERR_|connection closed|DevTools|images not loaded/;

// Runs inside the page. Returns a list of problems (empty when the cell is clean).
const CHECK = `(async () => {
  const problems = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Bring every image into view (instant, because the site may smooth-scroll) so lazy images load.
  for (const im of document.querySelectorAll('img')) {
    im.scrollIntoView({ block: 'center', behavior: 'instant' });
    await sleep(60);
  }
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
  await sleep(80);
  window.scrollTo({ top: 0, behavior: 'instant' });
  await sleep(500);
  // Give lazy images up to 10 seconds to arrive before judging them (a hosted link can be slow).
  for (let i = 0; i < 100; i++) {
    const pending = Array.from(document.querySelectorAll('img')).filter((im) => !im.complete);
    if (!pending.length) break;
    await sleep(100);
  }

  const visible = (el) => {
    if (!el.isConnected) return false;
    if (el.closest('[hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    // Visually hidden helpers (1px clip) do not count as visible.
    if (r.width <= 1 || r.height <= 1) return false;
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      if (getComputedStyle(p).display === 'none') return false;
    }
    return true;
  };
  const label = (el) => {
    const t = (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 30);
    return el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + (t ? ' "' + t + '"' : '');
  };

  if (document.documentElement.scrollWidth > innerWidth) {
    problems.push('horizontal scroll (' + document.documentElement.scrollWidth + ' > ' + innerWidth + ')');
  }
  if (document.documentElement.lang !== 'en-ZA') problems.push('html lang is ' + document.documentElement.lang);
  const robots = document.querySelector('meta[name=robots]');
  if (!robots || robots.content !== 'noindex, nofollow') problems.push('robots meta is not noindex, nofollow');

  const h1 = Array.from(document.querySelectorAll('h1')).filter(visible);
  if (h1.length !== 1) problems.push('visible h1 count is ' + h1.length);

  const text = document.body.innerText || '';
  if (text.indexOf('{') !== -1) problems.push('raw { token in visible text');
  if (/\\bundefined\\b/.test(text)) problems.push('"undefined" in visible text');
  if (/\\bnull\\b/.test(text)) problems.push('"null" in visible text');

  const small = [];
  const tappable = document.querySelectorAll('a, button, select, label.chip, label.service-chip, input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]), textarea');
  for (const el of tappable) {
    if (el.classList.contains('skip-link')) continue;
    if (el.classList.contains('visually-hidden')) continue;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const isField = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT');
    const needW = !isField;
    if (r.height < 47.5 || (needW && r.width < 47.5)) {
      small.push(label(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }
  if (small.length) problems.push('tap targets under 48px: ' + small.slice(0, 4).join('; ') + (small.length > 4 ? ' (+' + (small.length - 4) + ' more)' : ''));

  const broken = [];
  for (const img of document.querySelectorAll('img')) {
    if (!visible(img)) continue;
    if (!img.complete || !(img.naturalWidth > 0)) broken.push(img.getAttribute('src'));
  }
  if (broken.length) problems.push('images not loaded: ' + broken.join(', '));

  return problems;
})()`;

const CLEAN_CHECK = `(async () => {
  await new Promise((r) => setTimeout(r, 400));
  const shown = Array.from(document.querySelectorAll('[data-demo-ui]')).filter((el) => {
    if (el.closest('[hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  return shown.map((el) => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''));
})()`;

const NAME_CHECK = `(() => {
  const el = document.querySelector('header .wordmark__name') || document.querySelector('.wordmark__name');
  const r = el.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2;
  return { height: Math.round(r.height), lines: Math.round(r.height / lh) };
})()`;

function pageUrl(base, page, params) {
  const u = new URL(page, base);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

function evalValue(res) {
  const line = res.lines.find((l) => l.startsWith('eval: '));
  if (!line) return undefined;
  return JSON.parse(line.slice('eval: '.length));
}

async function runCell(cell) {
  const { url, width, height, kind } = cell;
  const res = await probe(url, { width, height }, [{ type: 'eval', arg: kind === 'clean' ? CLEAN_CHECK : kind === 'name' ? NAME_CHECK : CHECK }]);
  const value = evalValue(res);
  const problems = [];
  if (!res.ok) {
    const fail = res.lines.filter((l) => !/^(ok|eval|note):/.test(l));
    problems.push(...(fail.length ? fail : ['probe exited ' + res.code]));
  }
  if (kind === 'matrix' && Array.isArray(value)) problems.push(...value);
  if (kind === 'clean' && Array.isArray(value) && value.length) problems.push('demo controls visible with clean=1: ' + value.join(', '));
  if (kind === 'name' && value) {
    return { cell, problems, note: `wordmark name is ${value.height}px tall (${value.lines} line${value.lines === 1 ? '' : 's'})` };
  }
  if (kind !== 'name' && value === undefined && problems.length === 0) problems.push('no result from the page');
  return { cell, problems };
}

async function runAll(cells) {
  const results = new Array(cells.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= cells.length) return;
      results[i] = await runCell(cells[i]);
      // A slow network is not a site fault: run a cell again once when the only trouble was a timeout.
      if (results[i].problems.length && results[i].problems.every((p) => RETRY_PATTERN.test(p))) {
        results[i] = await runCell(cells[i]);
      }
      const r = results[i];
      const tag = `${r.cell.kind} ${r.cell.page} look=${r.cell.look} ${r.cell.width}x${r.cell.height}`;
      if (r.problems.length) console.log(`FAIL ${tag}: ${r.problems.join(' | ')}`);
      else console.log(`ok   ${tag}${r.note ? ' (' + r.note + ')' : ''}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

async function main() {
  const base = process.argv[2];
  if (!base || !/^(file|https?):\/\/.*\/$/.test(base)) {
    console.error('usage: node tools/sweep.mjs <baseUrl ending in a slash>\n  for disk use file://$PWD/');
    process.exit(2);
  }

  const cells = [];
  for (const page of PAGES) {
    for (const look of LOOKS) {
      for (const [width, height] of SIZES) {
        cells.push({ kind: 'matrix', page, look, width, height, url: pageUrl(base, page, { look }) });
      }
    }
  }
  for (const page of PAGES) {
    for (const look of LOOKS) {
      cells.push({ kind: 'clean', page, look, width: 390, height: 844, url: pageUrl(base, page, { look, clean: '1' }) });
    }
  }
  for (const look of LOOKS) {
    cells.push({ kind: 'name', page: 'index.html', look, width: 360, height: 640, url: pageUrl(base, 'index.html', { look, name: '1' }) });
  }

  const results = await runAll(cells);
  const failed = results.filter((r) => r.problems.length).length;
  console.log(`sweep: ${results.length - failed} of ${results.length} cells ok, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main();
