// Drives a real Chrome, Edge or Chromium over its DevTools protocol, for the tests.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const exe = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
export const hasBrowser = Boolean(exe);

export async function start() {
  const dir = mkdtempSync(join(tmpdir(), 'resumecooker-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, bad) => { let s = ''; proc.stderr.on('data', (d) => { s += d; const m = /listening on (ws:\S+)/.exec(s); if (m) ok(m[1]); }); proc.once('exit', () => bad(new Error('browser closed'))); });
  const ws = new WebSocket(url); await new Promise((ok) => { ws.onopen = ok; });
  let id = 0; const calls = new Map(), errors = [], requests = []; let loaded = () => {};
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { calls.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const c = calls.get(m.id); calls.delete(m.id); m.error ? c.bad(new Error(m.error.message)) : c.ok(m.result); }
    if (m.method === 'Page.loadEventFired') loaded();
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
    if (m.method === 'Network.requestWillBeSent' && !/^(data|blob|file):/.test(m.params.request.url)) requests.push(m.params.request.url);
  };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await send(`${d}.enable`, {}, s);
  return {
    errors, requests, send: (m, p) => send(m, p, s),
    async open(u) { const done = new Promise((ok) => { loaded = ok; }); await send('Page.navigate', { url: u }, s); await done; },
    async run(code) { const r = await send('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }, s); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; },
    async pdf() { return Buffer.from((await send('Page.printToPDF', { preferCSSPageSize: true }, s)).data, 'base64'); }, // no background option on purpose: students may not tick it
    async stop() { await send('Browser.close').catch(() => {}); await new Promise((ok) => (proc.exitCode != null ? ok() : proc.once('exit', ok))); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder */ } },
  };
}
