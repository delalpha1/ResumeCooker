import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:'; process.env.PORT = '0';
const { server } = await import('../server.js');
const { closeBrowser } = await import('../pdf.js');
let base;
before(async () => { if (!server.listening) await new Promise((ok) => server.once('listening', ok)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await closeBrowser(); server.close(); server.closeAllConnections(); });

const call = async (method, path, { body, cookie, headers } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, r, v: r.headers.get('content-type')?.includes('json') ? await r.json() : null };
};
const signup = async (email, password = 'correct horse') => { const x = await call('POST', '/api/signup', { body: { email, password } }); return { ...x, cookie: x.r.headers.get('set-cookie')?.split(';')[0] }; };

test('accounts need a smail address and a real password', async () => {
  assert.equal((await signup('someone@gmail.com')).status, 400);
  assert.equal((await signup('x@smail.iitm.ac.in.evil.com')).status, 400);
  assert.equal((await signup('ab24b001@smail.iitm.ac.in', 'short')).status, 400);
  const a = await signup('AB24B001@smail.iitm.ac.in');
  assert.equal(a.status, 201);
  assert.match(a.r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.equal((await signup('ab24b001@smail.iitm.ac.in')).status, 409);
  assert.equal((await call('POST', '/api/login', { body: { email: 'ab24b001@smail.iitm.ac.in', password: 'wrong' } })).status, 401);
  assert.equal((await call('POST', '/api/login', { body: { email: 'ab24b001@smail.iitm.ac.in', password: 'correct horse' } })).status, 200);
  await call('POST', '/api/logout', { cookie: a.cookie, body: {} });
  assert.equal((await call('GET', '/api/me', { cookie: a.cookie })).status, 401);
});
test('guessing passwords gets blocked', async () => {
  await signup('ab24b009@smail.iitm.ac.in');
  let last; for (let i = 0; i < 11; i++) last = await call('POST', '/api/login', { body: { email: 'ab24b009@smail.iitm.ac.in', password: 'nope' + i } });
  assert.equal(last.status, 429);
});
test('students only reach their own resumes', async () => {
  const a = await signup('ab24b002@smail.iitm.ac.in'), b = await signup('ab24b003@smail.iitm.ac.in');
  const { v } = await call('POST', '/api/resumes', { cookie: a.cookie, body: { title: 'One' } });
  for (const [m, p, body] of [['GET', ''], ['GET', '/pdf'], ['DELETE', ''], ['PUT', '', { title: 'x', data: v.data, rev: 1 }]]) assert.equal((await call(m, `/api/resumes/${v.id}${p}`, { cookie: b.cookie, body })).status, 404);
  assert.equal((await call('POST', '/api/resumes', { cookie: b.cookie, body: { copy: v.id } })).status, 404);
  assert.equal((await call('GET', `/api/resumes/${v.id}`)).status, 401);
  assert.equal((await call('DELETE', `/api/resumes/${v.id}`, { cookie: a.cookie, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call('PUT', `/api/resumes/${v.id}`, { cookie: a.cookie, body: { title: 'Two', data: v.data, rev: 1 } })).v.rev, 2);
  assert.equal((await call('PUT', `/api/resumes/${v.id}`, { cookie: a.cookie, body: { title: 'Old', data: v.data, rev: 1 } })).status, 409);
  const c = await call('POST', '/api/resumes', { cookie: a.cookie, body: { copy: v.id } });
  assert.equal(c.v.title, 'Two (copy)');
  assert.equal((await call('GET', '/api/resumes', { cookie: a.cookie })).v.length, 2);
  assert.equal((await call('DELETE', `/api/resumes/${v.id}`, { cookie: a.cookie })).status, 200);
});
test('private files are not served', async () => {
  for (const p of ['/../server.js', '/..%2fserver.js', '/%2e%2e/data/resumes.db', '/..%5cpackage.json', '/print/guess', '/fonts/files/carlito-..%2f..%2fpackage.json']) assert.notEqual((await call('GET', p)).status, 200, p);
  assert.equal((await call('GET', '/fonts/carlito.css')).status, 200);
});
test('the PDF is one A4 page', async () => {
  const a = await signup('ab24b004@smail.iitm.ac.in');
  const { v } = await call('POST', '/api/resumes', { cookie: a.cookie, body: {} });
  const r = await fetch(`${base}/api/resumes/${v.id}/pdf`, { headers: { cookie: a.cookie } });
  const raw = Buffer.from(await r.arrayBuffer()).toString('latin1');
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal((raw.match(/\/Type\s*\/Page\b/g) ?? []).length, 1);
  const [, w, h] = /MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(raw);
  assert.ok(Math.abs(w - 595.28) < 1 && Math.abs(h - 841.89) < 1, `${w}x${h}`);
});
