import { createServer } from 'node:http';
import { randomBytes, randomInt, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { printPdf, closeBrowser } from './pdf.js';
import { mailOn, sendCode } from './mail.js';
import { renderSheet, blankResume, escapeHtml, FONTS } from './public/shared/render.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '127.0.0.1';
const SECURE = process.env.COOKIE_SECURE === '1'; // set to 1 when served over https
const PROXY = process.env.TRUST_PROXY === '1'; // the host's proxy tells us the visitor's address
if (!mailOn && !['127.0.0.1', 'localhost', '::1'].includes(HOST)) throw new Error('Set BREVO_API_KEY and MAIL_FROM before opening the site to others, so that smail addresses are confirmed');
const EMAIL = /^[a-z0-9][a-z0-9._-]{1,40}@smail\.iitm\.ac\.in$/;
const MAX_BODY = 400_000, MAX_RESUMES = 50, SESSION_DAYS = 30;

const DB = process.env.DB_PATH ?? join(ROOT, 'data', 'resumes.db');
if (DB !== ':memory:') mkdirSync(dirname(DB), { recursive: true });
const db = new DatabaseSync(DB);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resumes(id TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, data TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS codes(email TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, pass TEXT, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(email, kind));
CREATE INDEX IF NOT EXISTS resumes_user ON resumes(user, updated);`);
const q = Object.fromEntries(Object.entries({
  userByEmail: 'SELECT * FROM users WHERE email=?',
  addUser: 'INSERT INTO users(email,pass,created) VALUES(?,?,?)',
  addSession: 'INSERT INTO sessions VALUES(?,?,?)',
  session: 'SELECT u.id,u.email FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND s.expires>?',
  endSession: 'DELETE FROM sessions WHERE token=?',
  purge: 'DELETE FROM sessions WHERE expires<=?',
  endAll: 'DELETE FROM sessions WHERE user=?',
  setPass: 'UPDATE users SET pass=? WHERE id=?',
  putCode: 'INSERT OR REPLACE INTO codes(email,kind,code,pass,expires) VALUES(?,?,?,?,?)',
  code: 'SELECT * FROM codes WHERE email=? AND kind=? AND expires>?',
  codeMiss: 'UPDATE codes SET tries=tries+1 WHERE email=? AND kind=?',
  dropCode: 'DELETE FROM codes WHERE email=? AND kind=?',
  purgeCodes: 'DELETE FROM codes WHERE expires<=?',
  list: 'SELECT id,title,data,rev,updated FROM resumes WHERE user=? ORDER BY updated DESC',
  count: 'SELECT count(*) n FROM resumes WHERE user=?',
  get: 'SELECT id,title,data,rev,updated FROM resumes WHERE id=? AND user=?',
  add: 'INSERT INTO resumes(id,user,title,data,updated) VALUES(?,?,?,?,?)',
  save: 'UPDATE resumes SET title=?,data=?,rev=rev+1,updated=? WHERE id=? AND user=? AND rev=?',
  del: 'DELETE FROM resumes WHERE id=? AND user=?',
}).map(([k, sql]) => [k, db.prepare(sql)]));

class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const scryptP = promisify(scrypt);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const hashPass = async (p, salt = randomBytes(16).toString('hex')) => `${salt}:${(await scryptP(p, salt, 64)).toString('hex')}`;
const checkPass = async (p, stored) => timingSafeEqual(Buffer.from(await hashPass(p, stored.split(':')[0])), Buffer.from(stored));
const DUMMY = await hashPass('not a real password');

// Slow down password guessing: 10 wrong tries per account, or 200 per address, in 15 minutes.
const tries = new Map();
const blocked = (key, max) => { const t = tries.get(key); return t && t.until > Date.now() && t.n >= max; };
const miss = (key, mins = 15) => { const t = tries.get(key); if (t && t.until > Date.now()) t.n++; else tries.set(key, { n: 1, until: Date.now() + mins * 60_000 }); };
const prints = new Map(); // one-time pages for the PDF browser
setInterval(() => { const now = Date.now(); for (const [k, t] of tries) if (t.until < now) tries.delete(k); q.purge.run(now); q.purgeCodes.run(now); }, 10 * 60_000).unref();

const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': CSP, ...headers });
  res.end(body);
}
const json = (res, status, obj, headers) => send(res, status, JSON.stringify(obj), { 'Content-Type': TYPES['.js'].replace('text/javascript', 'application/json'), 'Cache-Control': 'no-store', ...headers });

async function body(req) {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw new Fail(415, 'Send JSON');
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX_BODY) throw new Fail(413, 'This resume is too large to save'); parts.push(c); }
  let v; try { v = JSON.parse(Buffer.concat(parts)); } catch { throw new Fail(400, 'Could not read that'); }
  if (!v || typeof v !== 'object') throw new Fail(400, 'Could not read that');
  return v;
}
const tokenOf = (req) => /(?:^|;\s*)rc=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
const cookie = (t, age) => ({ 'Set-Cookie': `rc=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${SECURE ? '; Secure' : ''}` });
function newSession(user) {
  const t = randomBytes(32).toString('base64url');
  q.addSession.run(sha(t), user, Date.now() + SESSION_DAYS * 864e5);
  return cookie(t, SESSION_DAYS * 86400);
}
const goodPass = (p) => { if (p.length < 8 || p.length > 200) throw new Fail(400, 'Use a password with at least 8 characters'); };
async function mailCode(email, kind, pass, ip) {
  if (blocked(`wait:${email}`, 1)) throw new Fail(429, 'We just sent a code. Wait a minute before asking for another.');
  if (blocked(`mail:${email}`, 5) || blocked(`mail:${ip}`, 100)) throw new Fail(429, 'Too many codes requested. Try again in an hour.');
  miss(`wait:${email}`, 1); miss(`mail:${email}`, 60); miss(`mail:${ip}`, 60);
  const code = String(randomInt(1e6)).padStart(6, '0');
  q.putCode.run(email, kind, sha(code), pass, Date.now() + 15 * 60_000);
  try { await sendCode(email, code, kind); } catch (e) {
    console.error('Could not send a code:', e.message); q.dropCode.run(email, kind); tries.delete(`wait:${email}`);
    throw new Fail(502, 'We could not send the email. Please try again in a few minutes.');
  }
}
function useCode(email, kind, code) {
  const c = q.code.get(email, kind, Date.now());
  if (!c || c.tries >= 5) throw new Fail(400, 'That code has expired. Ask for a new one.');
  if (sha(String(code ?? '').replace(/\s/g, '')) !== c.code) { q.codeMiss.run(email, kind); throw new Fail(400, 'That code is not right. Check the latest email from us.'); }
  return c;
}
const title = (t) => String(t ?? '').trim().slice(0, 80) || 'Untitled resume';
const checkData = (d) => { if (!d || typeof d !== 'object' || !Array.isArray(d.blocks)) throw new Fail(400, 'That is not a resume'); return d; };
const out = (r) => ({ ...r, data: JSON.parse(r.data) });

function printPage(r) {
  const data = JSON.parse(r.data), { html, css } = renderSheet(data);
  const fonts = Object.keys(FONTS).map((f) => `<link rel="stylesheet" href="/fonts/${f}.css">`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escapeHtml([data.details?.name, data.details?.roll].filter(Boolean).join(' ') || r.title)}</title>${fonts}<link rel="stylesheet" href="/sheet.css"><style>html,body{margin:0;padding:0}@page{margin:0}.sheet{overflow:hidden;break-after:avoid}</style><div class="sheet" style="${escapeHtml(css)}">${html}</div></html>`;
}

async function api(req, res, path) {
  const m = req.method;
  if (m !== 'GET') { // block other sites from acting for a signed-in student
    const o = req.headers.origin;
    if (o && new URL(o).host !== req.headers.host) throw new Fail(403, 'Blocked');
  }
  if (m === 'POST' && ['/api/signup', '/api/login', '/api/confirm', '/api/forgot', '/api/reset'].includes(path)) {
    const b = await body(req);
    const email = String(b.email ?? '').trim().toLowerCase(), pass = String(b.password ?? '');
    const ip = `ip:${(PROXY && (req.headers['x-real-ip'] || req.headers['x-forwarded-for']?.split(',').at(-1).trim())) || req.socket.remoteAddress}`;
    if (!EMAIL.test(email)) throw new Fail(400, 'Use your smail address, like ab24b001@smail.iitm.ac.in');
    if (blocked(email, 10) || blocked(ip, 200)) throw new Fail(429, 'Too many tries. Wait 15 minutes and try again.');
    if (path === '/api/signup') {
      goodPass(pass);
      if (q.userByEmail.get(email)) { miss(ip); throw new Fail(409, 'This smail already has an account. Log in instead.'); }
      const h = await hashPass(pass);
      if (mailOn) { await mailCode(email, 'signup', h, ip); return json(res, 202, { confirm: true }); }
      let id; try { id = q.addUser.run(email, h, Date.now()).lastInsertRowid; } catch { throw new Fail(409, 'This smail already has an account. Log in instead.'); }
      return json(res, 201, { email }, newSession(id));
    }
    if (path === '/api/confirm') {
      const c = useCode(email, 'signup', b.code);
      // The password must match too, so nobody can slip their own password into another student's sign-up.
      if (!await checkPass(pass.slice(0, 200), c.pass)) throw new Fail(400, 'That code is not right. Check the latest email from us.');
      let id; try { id = q.addUser.run(email, c.pass, Date.now()).lastInsertRowid; } catch { throw new Fail(409, 'This smail already has an account. Log in instead.'); }
      q.dropCode.run(email, 'signup');
      return json(res, 201, { email }, newSession(id));
    }
    const u = q.userByEmail.get(email);
    if (path === '/api/forgot') {
      if (!mailOn) throw new Fail(503, 'Password reset is not set up on this copy of the site yet.');
      if (!u) { miss(ip); throw new Fail(404, 'There is no account with that smail. Create one instead.'); }
      await mailCode(email, 'reset', null, ip);
      return json(res, 202, {});
    }
    if (path === '/api/reset') {
      goodPass(pass);
      useCode(email, 'reset', b.code);
      if (!u) throw new Fail(400, 'That code has expired. Ask for a new one.');
      q.dropCode.run(email, 'reset'); // before the slow hash, so a code works once
      q.setPass.run(await hashPass(pass), u.id); q.endAll.run(u.id); tries.delete(email);
      return json(res, 200, { email }, newSession(u.id));
    }
    if (!await checkPass(pass.slice(0, 200), u?.pass ?? DUMMY) || !u) { miss(email); miss(ip); throw new Fail(401, 'That smail and password do not match'); }
    tries.delete(email);
    return json(res, 200, { email }, newSession(u.id));
  }
  if (m === 'POST' && path === '/api/logout') { const t = tokenOf(req); if (t) q.endSession.run(sha(t)); return json(res, 200, {}, cookie('', 0)); }

  const t = tokenOf(req), user = t && q.session.get(sha(t), Date.now());
  if (!user) throw new Fail(401, 'Please log in');
  if (m === 'GET' && path === '/api/me') return json(res, 200, { email: user.email });
  if (path === '/api/resumes') {
    if (m === 'GET') return json(res, 200, q.list.all(user.id).map(out));
    if (m === 'POST') {
      const b = await body(req);
      if (q.count.get(user.id).n >= MAX_RESUMES) throw new Fail(400, `You can keep up to ${MAX_RESUMES} resumes. Delete one first.`);
      let data = blankResume(), name = title(b.title);
      if (b.copy) {
        const src = q.get.get(String(b.copy), user.id);
        if (!src) throw new Fail(404, 'Resume not found');
        data = JSON.parse(src.data); name = title(`${src.title.slice(0, 73)} (copy)`);
      }
      const id = randomBytes(9).toString('base64url');
      q.add.run(id, user.id, name, JSON.stringify(data), Date.now());
      return json(res, 201, out(q.get.get(id, user.id)));
    }
  }
  const hit = /^\/api\/resumes\/([\w-]+)(\/pdf)?$/.exec(path);
  if (hit) {
    const r = q.get.get(hit[1], user.id);
    if (!r) throw new Fail(404, 'Resume not found');
    if (hit[2] && m === 'GET') {
      const key = randomBytes(24).toString('base64url');
      prints.set(key, printPage(r));
      let pdf; try { pdf = await printPdf(`http://127.0.0.1:${server.address().port}/print/${key}`); } finally { prints.delete(key); }
      const roll = JSON.parse(r.data).details?.roll ?? '';
      const file = `${roll} ${r.title}`.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '_') || 'resume';
      return send(res, 200, pdf, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${file}.pdf"`, 'Cache-Control': 'no-store' });
    }
    if (!hit[2] && m === 'GET') return json(res, 200, out(r));
    if (!hit[2] && m === 'PUT') {
      const b = await body(req);
      const ok = q.save.run(title(b.title), JSON.stringify(checkData(b.data)), Date.now(), r.id, user.id, Number(b.rev) || 0);
      if (!ok.changes) throw new Fail(409, 'This resume was changed in another tab. Reload to get the latest version.');
      return json(res, 200, { rev: r.rev + 1 });
    }
    if (!hit[2] && m === 'DELETE') { q.del.run(r.id, user.id); return json(res, 200, {}); }
  }
  throw new Fail(404, 'Not found');
}

async function page(req, res, path) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Fail(405, 'Not allowed');
  const print = /^\/print\/([\w-]+)$/.exec(path);
  if (print) {
    const html = prints.get(print[1]);
    if (!html) throw new Fail(404, 'Not found');
    return send(res, 200, html, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP + "; script-src 'none'" });
  }
  const css = /^\/fonts\/(\w+)\.css$/.exec(path), file = /^\/fonts\/files\/((\w+?)-[\w-]+\.woff2?)$/.exec(path);
  if (css && Object.hasOwn(FONTS, css[1])) {
    const dir = join(ROOT, 'node_modules', '@fontsource', css[1]);
    const parts = await Promise.all(['400', '400-italic', '700', '700-italic'].map((n) => readFile(join(dir, `${n}.css`), 'utf8')));
    return send(res, 200, parts.join('\n').replace(/font-display:\s*swap/g, 'font-display: block'), { 'Content-Type': TYPES['.css'], 'Cache-Control': 'public, max-age=86400' });
  }
  let full;
  if (file && Object.hasOwn(FONTS, file[2])) full = join(ROOT, 'node_modules', '@fontsource', file[2], 'files', file[1]);
  else {
    const pub = join(ROOT, 'public');
    full = normalize(join(pub, path === '/' ? 'index.html' : path));
    if (!full.startsWith(pub + sep)) throw new Fail(404, 'Not found');
  }
  let buf; try { buf = await readFile(full); } catch { throw new Fail(404, 'Not found'); }
  send(res, 200, req.method === 'HEAD' ? undefined : buf, { 'Content-Type': TYPES[extname(full)] ?? 'application/octet-stream', 'Cache-Control': file ? 'public, max-age=31536000, immutable' : 'no-cache' });
}

export const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    await (path.startsWith('/api/') ? api : page)(req, res, path);
  } catch (e) {
    const known = e instanceof Fail;
    if (!known && !(e instanceof URIError)) console.error(e);
    if (!res.headersSent) json(res, known ? e.status : 500, { error: known ? e.message : 'Something went wrong. Please try again.' });
    else res.end();
  }
});
server.listen(PORT, HOST, () => console.log(`ResumeCooker is running at http://localhost:${server.address().port}`));
const stop = async () => { await closeBrowser(); server.close(() => process.exit(0)); server.closeAllConnections(); };
process.once('SIGINT', stop); process.once('SIGTERM', stop);
