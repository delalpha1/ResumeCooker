import { renderSheet, PAGE, escapeHtml as e } from './shared/render.js';
import { openEditor } from './editor.js';

const app = document.getElementById('app');
let closeView = null;

export function toast(msg, ms = 3500) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}

export async function api(method, path, body, opts = {}) {
  let r;
  try { r = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body), ...opts }); } catch { throw Object.assign(new Error('Could not reach the website. Check your connection.'), { status: 0 }); }
  const v = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !/login|signup|confirm|forgot|reset/.test(path)) showAuth();
    throw Object.assign(new Error(v.error ?? 'Something went wrong'), { status: r.status });
  }
  return v;
}

const AUTH = {
  login: { h: 'Log in', p: 'Build your resume in the IITM format, without fighting Word.', go: 'Log in', path: '/login', f: ['email', 'password'] },
  signup: { h: 'Create your account', p: 'Build your resume in the IITM format, without fighting Word.', go: 'Create account', path: '/signup', f: ['email', 'password', 'again'], fresh: true },
  confirm: { h: 'Check your smail', go: 'Confirm', path: '/confirm', f: ['code'], again: '/signup' },
  forgot: { h: 'Reset your password', p: 'We will email a code to your smail.', go: 'Send code', path: '/forgot', f: ['email'] },
  reset: { h: 'Choose a new password', go: 'Save and log in', path: '/reset', f: ['code', 'password', 'again'], fresh: true, again: '/forgot' },
};
function showAuth(mode = 'login', was = {}) {
  closeView?.(); closeView = null;
  const m = AUTH[mode], field = {
    email: () => `<label>Smail address<input name="email" type="email" autocomplete="username" placeholder="ab24b001@smail.iitm.ac.in" value="${e(was.email)}" required></label>`,
    code: () => '<label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></label>',
    password: () => `<label>${mode === 'reset' ? 'New password' : 'Password'}<input name="password" type="password" autocomplete="${m.fresh ? 'new-password' : 'current-password'}" minlength="${m.fresh ? 8 : 1}" required>${m.fresh ? '<small>At least 8 characters. Choose a new one, not your institute password.</small>' : ''}</label>`,
    again: () => '<label>Repeat password<input name="again" type="password" autocomplete="new-password" required></label>',
  };
  const link = (to, text) => `<button type="button" class="link" data-to="${to}">${text}</button>`;
  app.innerHTML = `<main class="auth"><form>
    <img src="/iitm-logo.png" alt="IIT Madras logo">
    <div><h1>${m.h}</h1><p class="hint">${m.p ?? `We sent a 6-digit code to ${e(was.email)}. It can take a minute, so check spam too.`}</p></div>
    ${m.f.map((k) => field[k]()).join('')}
    <p class="err" role="alert"></p>
    <button class="main">${m.go}</button>
    <p class="hint">${mode === 'login' ? `New here? ${link('signup', 'Create an account')}<br>${link('forgot', 'Forgot your password?')}` : `${m.again ? '<button type="button" class="link" id="resend">Send a new code</button> or ' : ''}${link('login', m.again ? 'go back to log in' : 'Back to log in')}`}</p>
  </form></main>`;
  const f = app.querySelector('form'), err = app.querySelector('.err'), el = f.elements;
  f.querySelector('input').focus();
  f.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => showAuth(b.dataset.to, { email: el.email?.value ?? was.email }); });
  const again = f.querySelector('#resend');
  if (again) again.onclick = async () => { err.textContent = ''; again.disabled = true; try { await api('POST', m.again, was); toast('New code sent'); } catch (x) { err.textContent = x.message; } again.disabled = false; };
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (el.again && el.password.value !== el.again.value) { err.textContent = 'The two passwords do not match'; return; }
    const v = { email: el.email?.value ?? was.email, password: el.password?.value ?? was.password, code: el.code?.value };
    const btn = f.querySelector('.main'); btn.disabled = true; err.textContent = '';
    try {
      const r = await api('POST', m.path, v);
      if (mode === 'forgot') showAuth('reset', { email: v.email }); else if (r.confirm) showAuth('confirm', { email: v.email, password: v.password }); else route();
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  };
}

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

async function showDash(email) {
  const list = await api('GET', '/resumes');
  app.innerHTML = `<div class="top"><img src="/iitm-logo.png" alt=""><b>ResumeCooker</b><span class="sp"></span><span class="hint">${e(email)}</span><button id="out">Log out</button></div>
  <main class="dash"><h1>Your resumes</h1><div class="grid"><button class="new" id="new"><span>+</span>Create resume</button>
  ${list.map((r) => { const s = renderSheet(r.data); return `<article class="card" data-id="${e(r.id)}"><button class="thumb" aria-label="Open ${e(r.title)}"><div class="sheet" style="${e(s.css)}">${s.html}</div></button>
    <div class="meta"><h2>${e(r.title)}</h2><span class="hint">Edited ${ago(r.updated)}</span><div class="acts"><button data-a="open">Open</button><button data-a="copy">Duplicate</button><button data-a="del" class="danger">Delete</button></div></div></article>`; }).join('')}</div></main>`;
  const size = () => app.querySelectorAll('.thumb').forEach((t) => { t.firstElementChild.style.transform = `scale(${t.clientWidth / (PAGE.w * 4)})`; });
  size(); addEventListener('resize', size); closeView = () => removeEventListener('resize', size);
  app.querySelectorAll('.thumb a, .thumb [tabindex]').forEach((a) => a.setAttribute('tabindex', '-1'));
  const go = (id) => { location.hash = `#/r/${id}`; };
  document.getElementById('out').onclick = async () => { await api('POST', '/logout', {}).catch(() => {}); showAuth(); };
  document.getElementById('new').onclick = async () => {
    try { go((await api('POST', '/resumes', { title: list.length ? `Resume ${list.length + 1}` : 'My resume' })).id); } catch (x) { toast(x.message); }
  };
  app.querySelectorAll('.card').forEach((c) => c.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('button'); if (!btn) return;
    const a = btn.dataset.a ?? 'open', id = c.dataset.id, r = list.find((x) => x.id === id);
    ev.preventDefault();
    try {
      if (a === 'open') go(id);
      if (a === 'copy') { await api('POST', '/resumes', { copy: id }); route(); }
      if (a === 'del' && confirm(`Delete "${r.title}"? This cannot be undone.`)) { await api('DELETE', `/resumes/${id}`); route(); }
    } catch (x) { toast(x.message); }
  }));
}

async function route() {
  await closeView?.(); closeView = null;
  try {
    const me = await api('GET', '/me');
    const id = /^#\/r\/([\w-]+)$/.exec(location.hash)?.[1];
    if (!id) return await showDash(me.email);
    const [r, all] = await Promise.all([api('GET', `/resumes/${id}`), api('GET', '/resumes')]);
    closeView = openEditor(app, r, all.find((x) => x.id !== id && x.data.details)?.data.details);
  } catch (x) {
    if (x.status === 401) return;
    if (x.status === 404) { toast('That resume was not found'); location.hash = ''; return; }
    app.innerHTML = `<main class="auth"><div><p>${e(x.message)}</p><p><button>Try again</button></p></div></main>`;
    app.querySelector('button').onclick = route;
  }
}
addEventListener('hashchange', route);
route();
