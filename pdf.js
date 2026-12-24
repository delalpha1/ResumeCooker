// Prints a page to PDF with a headless Chromium-family browser over the DevTools protocol.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const IDLE_MS = 5 * 60_000, MAX_PARALLEL = 3, TIMEOUT_MS = 20_000;

let starting = null, idle = null, running = 0;
const waiting = [];

async function launch() {
  const exe = CANDIDATES.find((p) => p && existsSync(p));
  if (!exe) throw new Error('No Chrome, Edge or Chromium found. Set CHROME_PATH.');
  const dir = mkdtempSync(join(tmpdir(), 'resumecooker-'));
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu'];
  if (process.env.CHROME_NO_SANDBOX === '1') args.push('--no-sandbox', '--disable-dev-shm-usage'); // only for containers that need it
  const proc = spawn(exe, [...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, bad) => {
    let buf = '';
    const t = setTimeout(() => { proc.kill(); bad(new Error('The PDF browser did not start')); }, TIMEOUT_MS);
    proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\S+)/.exec(buf); if (m) { clearTimeout(t); ok(m[1]); } });
    proc.once('error', (e) => { clearTimeout(t); bad(e); });
    proc.once('exit', () => { clearTimeout(t); bad(new Error('The PDF browser closed early')); });
  });
  const ws = new WebSocket(url);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('Could not reach the PDF browser')); });
  let id = 0;
  const calls = new Map(), events = new Set();
  const b = {
    alive: true,
    send: (method, params = {}, sessionId) => new Promise((ok, bad) => { calls.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId })); }),
    once: (method, sessionId) => new Promise((ok) => { const f = (m) => { if (m.method === method && m.sessionId === sessionId) { events.delete(f); ok(m.params); } }; events.add(f); }),
    close: () => { b.alive = false; b.send('Browser.close').catch(() => {}); },
  };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const c = calls.get(m.id); calls.delete(m.id); m.error ? c?.bad(new Error(m.error.message)) : c?.ok(m.result); } else for (const f of [...events]) f(m);
  };
  const gone = () => { b.alive = false; for (const c of calls.values()) c.bad(new Error('The PDF browser closed')); calls.clear(); };
  ws.onclose = gone;
  proc.once('exit', () => { gone(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder, the OS clears it */ } });
  return b;
}

async function browser() {
  const cur = starting && await starting.catch(() => null);
  if (cur?.alive) return cur;
  starting = launch();
  return starting;
}

export async function closeBrowser() {
  clearTimeout(idle);
  const b = starting && await starting.catch(() => null);
  if (b?.alive) b.close();
  starting = null;
}

export async function printPdf(url) {
  if (running >= MAX_PARALLEL) await new Promise((ok) => waiting.push(ok)); else running++;
  clearTimeout(idle);
  let b, targetId, timer;
  try {
    const work = (async () => {
      b = await browser();
      ({ targetId } = await b.send('Target.createTarget', { url: 'about:blank' }));
      const { sessionId: s } = await b.send('Target.attachToTarget', { targetId, flatten: true });
      await b.send('Page.enable', {}, s);
      const loaded = b.once('Page.loadEventFired', s);
      await b.send('Page.navigate', { url }, s);
      await loaded;
      await b.send('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>1)', awaitPromise: true }, s);
      // The sheet is laid out at 4px per point, i.e. 3x CSS size, so print it at one third.
      const { data } = await b.send('Page.printToPDF', { printBackground: true, scale: 1 / 3, paperWidth: 595.28 / 72, paperHeight: 841.89 / 72, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 }, s);
      return Buffer.from(data, 'base64');
    })();
    return await Promise.race([work, new Promise((_, bad) => { timer = setTimeout(() => bad(new Error('Making the PDF took too long')), TIMEOUT_MS); })]);
  } finally {
    clearTimeout(timer);
    if (targetId && b?.alive) b.send('Target.closeTarget', { targetId }).catch(() => {});
    const next = waiting.shift();
    if (next) next(); else running--;
    if (!running) { idle = setTimeout(closeBrowser, IDLE_MS); idle.unref(); }
  }
}
