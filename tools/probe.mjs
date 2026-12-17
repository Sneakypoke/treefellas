#!/usr/bin/env node
// Headless Chrome probe: opens a page, runs ordered steps, reports pass or fail.
//
// CLI:   node tools/probe.mjs <url> [options] [steps]
// Reuse: import { probe } from './probe.mjs'; await probe(url, options, steps)
//
// Options (applied before the first load):
//   --width <px>          viewport width (default 390)
//   --height <px>         viewport height (default 844)
//   --block-storage       localStorage and sessionStorage throw SecurityError
//   --block-url <text>    block requests whose URL contains text (repeatable)
//   --reduced-motion      emulate prefers-reduced-motion: reduce
//   --no-js               switch page script execution off (CDP Emulation.setScriptExecutionDisabled)
//
// Steps (run in command-line order after the first load):
//   --expect "<js>"             truthy passes, otherwise exit 1
//   --eval "<js>"               print the JSON value
//   --click "<selector>"        scroll into view, then click the centre
//   --type "<selector>" "<t>"   focus, then insert text
//   --key <name>                Escape, Tab, Enter, ArrowLeft or ArrowRight
//   --files "<selector>" "<abs path>,<abs path>"   set file input files
//   --goto "<url>"              navigate the same tab
//   --wait <ms>                 sleep
//   --wait-for "<js>"           poll up to 5000ms for a truthy value
//   --screenshot <path>         PNG; a path inside the repo is refused (exit 2)
//
// Exit codes: 0 ok, 1 failed step, 2 bad usage or refused screenshot,
// 3 uncaught page error (or console.error) seen during the run.
//
// Node built-ins only (global WebSocket and fetch, Node 22 or newer).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const KEYS = {
  Escape: { code: 'Escape', vk: 27 },
  Tab: { code: 'Tab', vk: 9 },
  Enter: { code: 'Enter', vk: 13, text: '\r' },
  ArrowLeft: { code: 'ArrowLeft', vk: 37 },
  ArrowRight: { code: 'ArrowRight', vk: 39 },
};

class StepFail extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

function isInsideRepo(p) {
  const root = realish(REPO_ROOT);
  const target = realish(p);
  return target === root || target.startsWith(root + path.sep);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id) {
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message));
        else p.resolve(m.result || {});
      } else {
        for (const h of [...this.handlers]) h(m);
      }
    });
    ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('connection closed'));
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  on(handler) {
    this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }
}

function launchChrome(chromePath, profileDir) {
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    'about:blank',
  ];
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  const wsUrl = new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('timed out waiting for Chrome DevTools')), 20000);
    child.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Chrome exited before DevTools was ready'));
    });
    child.stderr.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });
  return { child, wsUrl };
}

async function shutdown(child, cdp, profileDir) {
  try {
    if (cdp) await Promise.race([cdp.send('Browser.close'), sleep(1500)]);
  } catch {
    // ignore: we kill the process group next
  }
  if (child && child.pid) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // already gone
      }
    }
    await Promise.race([new Promise((r) => child.once('exit', r)), sleep(2000)]);
  }
  try {
    fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // best effort
  }
}

const CTX_GONE = /Cannot find context|Execution context was destroyed|context with specified id|Inspected target navigated/i;

export async function probe(url, options = {}, steps = []) {
  const opts = {
    width: 390,
    height: 844,
    blockStorage: false,
    blockUrls: [],
    reducedMotion: false,
    noJs: false,
    chromePath: process.env.CHROME_PATH || DEFAULT_CHROME,
    log: null,
    ...options,
  };
  const lines = [];
  const errors = [];
  const out = (s) => {
    lines.push(s);
    if (opts.log) opts.log(s);
  };
  const result = (code) => ({ ok: code === 0, code, lines, errors });

  // Validate before launching anything.
  for (const s of steps) {
    if (s.type === 'screenshot' && isInsideRepo(s.arg)) {
      out(`refused: screenshot path is inside the repo (${s.arg}); write it outside the repo`);
      return result(2);
    }
  }

  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-probe-'));
  let child = null;
  let cdp = null;
  let code = 0;
  const cleanupOnSignal = () => {
    try {
      if (child && child.pid) process.kill(-child.pid, 'SIGKILL');
    } catch {
      // gone
    }
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // best effort
    }
    process.exit(130);
  };
  process.once('SIGINT', cleanupOnSignal);
  process.once('SIGTERM', cleanupOnSignal);

  try {
    const launched = launchChrome(opts.chromePath, profileDir);
    child = launched.child;
    const wsUrl = await launched.wsUrl;
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('could not connect to Chrome DevTools')), { once: true });
    });
    cdp = new Cdp(ws);

    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => cdp.send(method, params, sessionId);

    cdp.on((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text;
        errors.push(`${String(desc).split('\n')[0]} (line ${d.lineNumber + 1})`);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        const text = m.params.args.map((a) => (a.value !== undefined ? a.value : a.description || a.type)).join(' ');
        errors.push(`console.error: ${text}`);
      } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
        out(`note: ${m.params.entry.text} ${m.params.entry.url || ''}`.trim());
      } else if (m.method === 'Network.loadingFailed' && !m.params.canceled) {
        out(`note: network failure ${m.params.errorText}`);
      }
    });

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Log.enable');

    // Phone widths get a 2x pixel ratio and touch emulation. The CDP "mobile" flag is left
    // off on purpose: with it on, a page without a viewport meta tag lays out at 980px, so
    // window.innerWidth would not equal the requested width. Scrollbars are hidden by the
    // Chrome flag, as on a phone.
    const phone = opts.width < 900;
    await send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: phone ? 2 : 1,
      mobile: false,
    });
    if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (opts.reducedMotion) {
      await send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
      });
    }
    if (opts.blockStorage) {
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `(() => {
          const blocked = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
          try { Object.defineProperty(window, 'localStorage', { get: blocked, configurable: true }); } catch (e) {}
          try { Object.defineProperty(window, 'sessionStorage', { get: blocked, configurable: true }); } catch (e) {}
        })();`,
      });
    }
    if (opts.noJs) {
      await send('Emulation.setScriptExecutionDisabled', { value: true });
    }
    if (opts.blockUrls.length) {
      await send('Network.setBlockedURLs', { urls: opts.blockUrls.map((u) => `*${u}*`) });
    }

    const waitLoad = () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          off();
          reject(new StepFail('timed out waiting for page load'));
        }, 20000);
        const off = cdp.on((m) => {
          if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') {
            clearTimeout(timer);
            off();
            resolve();
          }
        });
      });

    const navigate = async (target) => {
      const loaded = waitLoad();
      loaded.catch(() => {});
      const nav = await send('Page.navigate', { url: target });
      if (nav.errorText) throw new StepFail(`navigation to ${target} failed: ${nav.errorText}`);
      await loaded;
      await sleep(150);
    };

    // Evaluate, retrying when a navigation destroyed the execution context.
    const evaluate = async (expression) => {
      let lastErr;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
          if (r.exceptionDetails) {
            const d = r.exceptionDetails;
            const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text;
            throw new StepFail(`expression threw: ${String(desc).split('\n')[0]}`);
          }
          return r.result.value;
        } catch (e) {
          lastErr = e;
          if (e instanceof StepFail || !CTX_GONE.test(e.message)) throw e;
          await sleep(200);
        }
      }
      throw lastErr;
    };

    const q = (s) => JSON.stringify(s);

    await navigate(url);

    for (const step of steps) {
      switch (step.type) {
        case 'expect': {
          let value;
          try {
            value = await evaluate(step.arg);
          } catch (e) {
            throw new StepFail(`FAIL expect: ${step.arg} (${e.message})`);
          }
          if (!value) throw new StepFail(`FAIL expect: ${step.arg} (got ${JSON.stringify(value)})`);
          out(`ok: ${step.arg}`);
          break;
        }
        case 'eval': {
          const value = await evaluate(step.arg);
          out(`eval: ${JSON.stringify(value)}`);
          break;
        }
        case 'click': {
          // Smooth scrolling may still be running from an earlier step, so re-read the position until it holds still.
          const locate = `(() => {
            const el = document.querySelector(${q(step.arg)});
            if (!el) return null;
            el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          })()`;
          let box = await evaluate(locate);
          if (!box) throw new StepFail(`FAIL click: no element matches ${step.arg}`);
          for (let tries = 0; tries < 20; tries++) {
            await sleep(50);
            const again = await evaluate(locate);
            if (!again) break;
            const still = Math.abs(again.x - box.x) < 0.5 && Math.abs(again.y - box.y) < 0.5;
            box = again;
            if (still) break;
          }
          const base = { x: box.x, y: box.y, button: 'left', clickCount: 1 };
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
          await send('Input.dispatchMouseEvent', { ...base, type: 'mousePressed' });
          await send('Input.dispatchMouseEvent', { ...base, type: 'mouseReleased' });
          await sleep(50);
          out(`ok: click ${step.arg}`);
          break;
        }
        case 'type': {
          const found = await evaluate(`(() => {
            const el = document.querySelector(${q(step.arg)});
            if (!el) return false;
            el.focus();
            return document.activeElement === el;
          })()`);
          if (!found) throw new StepFail(`FAIL type: cannot focus ${step.arg}`);
          await send('Input.insertText', { text: step.arg2 });
          out(`ok: type ${step.arg}`);
          break;
        }
        case 'key': {
          const k = KEYS[step.arg];
          if (!k) throw new StepFail(`FAIL key: unsupported key ${step.arg}`);
          const base = { key: step.arg, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
          await send('Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...base, text: k.text });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
          await sleep(50);
          out(`ok: key ${step.arg}`);
          break;
        }
        case 'files': {
          const { root } = await send('DOM.getDocument', { depth: 0 });
          const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: step.arg });
          if (!nodeId) throw new StepFail(`FAIL files: no element matches ${step.arg}`);
          const files = step.arg2.split(',').map((f) => f.trim()).filter(Boolean);
          await send('DOM.setFileInputFiles', { files, nodeId });
          out(`ok: files ${step.arg} (${files.length})`);
          break;
        }
        case 'goto': {
          await navigate(step.arg);
          out(`ok: goto ${step.arg}`);
          break;
        }
        case 'wait': {
          await sleep(Number(step.arg) || 0);
          break;
        }
        case 'wait-for': {
          const deadline = Date.now() + 5000;
          let ok = false;
          while (Date.now() < deadline) {
            try {
              if (await evaluate(step.arg)) {
                ok = true;
                break;
              }
            } catch (e) {
              if (!(e instanceof StepFail)) throw e;
            }
            await sleep(100);
          }
          if (!ok) throw new StepFail(`FAIL wait-for: ${step.arg} (timed out after 5000ms)`);
          out(`ok: wait-for ${step.arg}`);
          break;
        }
        case 'screenshot': {
          const shot = await send('Page.captureScreenshot', { format: 'png' });
          fs.mkdirSync(path.dirname(path.resolve(step.arg)), { recursive: true });
          fs.writeFileSync(step.arg, Buffer.from(shot.data, 'base64'));
          out(`ok: screenshot ${step.arg}`);
          break;
        }
        default:
          throw new StepFail(`FAIL: unknown step ${step.type}`);
      }
    }
  } catch (e) {
    code = 1;
    out(e instanceof StepFail ? e.message : `FAIL: ${e.message}`);
  } finally {
    process.removeListener('SIGINT', cleanupOnSignal);
    process.removeListener('SIGTERM', cleanupOnSignal);
    await shutdown(child, cdp, profileDir);
  }

  for (const e of errors) out(`page error: ${e}`);
  if (code === 0 && errors.length) code = 3;
  return result(code);
}

const USAGE =
  'usage: node tools/probe.mjs <url> [--width px] [--height px] [--block-storage] [--block-url text] [--reduced-motion] [--no-js]\n' +
  '       [--expect js] [--eval js] [--click sel] [--type sel text] [--key name] [--files sel paths]\n' +
  '       [--goto url] [--wait ms] [--wait-for js] [--screenshot path]';

function parseArgs(argv) {
  const options = { blockUrls: [] };
  const steps = [];
  let url = null;
  const need = (i, n, flag) => {
    if (argv.length - 1 - i < n) throw new Error(`${flag} needs ${n} value(s)`);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--width': need(i, 1, a); options.width = Number(argv[++i]); break;
      case '--height': need(i, 1, a); options.height = Number(argv[++i]); break;
      case '--block-storage': options.blockStorage = true; break;
      case '--block-url': need(i, 1, a); options.blockUrls.push(argv[++i]); break;
      case '--reduced-motion': options.reducedMotion = true; break;
      case '--no-js': options.noJs = true; break;
      case '--expect': need(i, 1, a); steps.push({ type: 'expect', arg: argv[++i] }); break;
      case '--eval': need(i, 1, a); steps.push({ type: 'eval', arg: argv[++i] }); break;
      case '--click': need(i, 1, a); steps.push({ type: 'click', arg: argv[++i] }); break;
      case '--type': need(i, 2, a); steps.push({ type: 'type', arg: argv[++i], arg2: argv[++i] }); break;
      case '--key': need(i, 1, a); steps.push({ type: 'key', arg: argv[++i] }); break;
      case '--files': need(i, 2, a); steps.push({ type: 'files', arg: argv[++i], arg2: argv[++i] }); break;
      case '--goto': need(i, 1, a); steps.push({ type: 'goto', arg: argv[++i] }); break;
      case '--wait': need(i, 1, a); steps.push({ type: 'wait', arg: argv[++i] }); break;
      case '--wait-for': need(i, 1, a); steps.push({ type: 'wait-for', arg: argv[++i] }); break;
      case '--screenshot': need(i, 1, a); steps.push({ type: 'screenshot', arg: argv[++i] }); break;
      default:
        if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
        if (url) throw new Error(`unexpected extra argument ${a}`);
        url = a;
    }
  }
  if (!url) throw new Error('missing <url>');
  for (const k of ['width', 'height']) {
    if (k in options && !(options[k] > 0)) throw new Error(`--${k} must be a positive number`);
  }
  return { url, options, steps };
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`probe: ${e.message}\n${USAGE}`);
    process.exit(2);
  }
  const res = await probe(parsed.url, { ...parsed.options, log: (s) => console.log(s) }, parsed.steps);
  process.exit(res.code);
}
