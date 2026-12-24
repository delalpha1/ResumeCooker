import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const sent = []; let fail = false;
const box = createServer(async (req, res) => { let s = ''; for await (const c of req) s += c; sent.push({ key: req.headers['api-key'], ...JSON.parse(s) }); res.writeHead(fail ? 500 : 201, { 'Content-Type': 'application/json' }).end('{}'); });
await new Promise((ok) => box.listen(0, '127.0.0.1', ok));
Object.assign(process.env, { DB_PATH: ':memory:', PORT: '0', BREVO_API_KEY: 'test-key', MAIL_FROM: 'site@example.com', MAIL_API: `http://127.0.0.1:${box.address().port}` });
const { server } = await import('../server.js');
let base;
before(async () => { if (!server.listening) await new Promise((ok) => server.once('listening', ok)); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => { for (const s of [server, box]) { s.close(); s.closeAllConnections(); } });
const post = async (path, body, cookie) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) }, body: JSON.stringify(body) }); return { status: r.status, v: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
const code = () => /\b(\d{6})\b/.exec(sent.at(-1).textContent)[1];
const wrong = (c) => (c === '000000' ? '111111' : '000000');
const me = async (cookie) => (await fetch(`${base}/me`, { headers: { cookie } })).status;

test('an account exists only after the emailed code is entered', async () => {
  const a = { email: 'ab24b001@smail.iitm.ac.in', password: 'first password' };
  const s = await post('/signup', a);
  assert.deepEqual([s.status, s.v.confirm, s.cookie], [202, true, undefined]);
  assert.deepEqual([sent.at(-1).key, sent.at(-1).to, sent.at(-1).sender.email], ['test-key', [{ email: a.email }], 'site@example.com']);
  assert.equal((await post('/login', a)).status, 401);
  assert.equal((await post('/confirm', { ...a, code: wrong(code()) })).status, 400);
  assert.equal((await post('/confirm', { ...a, password: 'someone else set this', code: code() })).status, 400);
  assert.equal((await post('/signup', a)).status, 429);
  const c = await post('/confirm', { ...a, code: code() });
  assert.equal(c.status, 201); assert.equal(await me(c.cookie), 200);
  assert.equal((await post('/confirm', { ...a, code: code() })).status, 400);
});
test('a code stops working after five wrong tries', async () => {
  const a = { email: 'ab24b002@smail.iitm.ac.in', password: 'first password' };
  await post('/signup', a);
  for (let i = 0; i < 5; i++) await post('/confirm', { ...a, code: wrong(code()) });
  assert.match((await post('/confirm', { ...a, code: code() })).v.error, /expired/);
});
test('password reset changes the password and logs out other devices', async () => {
  const a = { email: 'ab24b003@smail.iitm.ac.in', password: 'first password' };
  await post('/signup', a); const old = await post('/confirm', { ...a, code: code() });
  assert.equal((await post('/forgot', { email: 'ab24b099@smail.iitm.ac.in' })).status, 404);
  assert.equal((await post('/forgot', a)).status, 429); // one code a minute
  const now = Date.now; Date.now = () => now() + 61_000;
  try {
    assert.equal((await post('/forgot', a)).status, 202);
    assert.equal((await post('/reset', { email: a.email, code: code(), password: 'short' })).status, 400);
    const r = await post('/reset', { email: a.email, code: code(), password: 'second password' });
    assert.equal(r.status, 200); assert.equal(await me(r.cookie), 200); assert.equal(await me(old.cookie), 401);
    assert.equal((await post('/reset', { email: a.email, code: code(), password: 'third password' })).status, 400);
    assert.equal((await post('/login', a)).status, 401);
    assert.equal((await post('/login', { ...a, password: 'second password' })).status, 200);
  } finally { Date.now = now; }
});
test('says so when the email could not be sent', async () => {
  fail = true; const a = { email: 'ab24b004@smail.iitm.ac.in', password: 'first password' };
  assert.equal((await post('/signup', a)).status, 502); fail = false;
  assert.equal((await post('/signup', a)).status, 202);
});
