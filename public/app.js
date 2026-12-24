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
    if (r.status === 401 && !/login|signup/.test(path)) showAuth();
    throw Object.assign(new Error(v.error ?? 'Something went wrong'), { status: r.status });
  }
  return v;
}

function showAuth(signup = false) {
  closeView?.(); closeView = null;
  app.innerHTML = `<main class="auth"><form>
    <img src="/iitm-logo.png" alt="IIT Madras logo">
    <div><h1>${signup ? 'Create your account' : 'Log in'}</h1><p class="hint">Build your resume in the IITM format, without fighting Word.</p></div>
    <label>Smail address<input name="email" type="email" autocomplete="username" placeholder="ab24b001@smail.iitm.ac.in" required></label>
    <label>Password<input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="${signup ? 8 : 1}" required>${signup ? '<small>At least 8 characters. Choose a new one, not your institute password.</small>' : ''}</label>
    ${signup ? '<label>Repeat password<input name="again" type="password" autocomplete="new-password" required></label>' : ''}
    <p class="err" role="alert"></p>
    <button class="main">${signup ? 'Create account' : 'Log in'}</button>
    <p class="hint">${signup ? 'Already have an account?' : 'New here?'} <button type="button" class="link">${signup ? 'Log in' : 'Create an account'}</button></p>
  </form></main>`;
  const f = app.querySelector('form'), err = app.querySelector('.err');
  f.email.focus();
  f.querySelector('.link').onclick = () => showAuth(!signup);
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (signup && f.password.value !== f.again.value) { err.textContent = 'The two passwords do not match'; return; }
    const btn = f.querySelector('.main'); btn.disabled = true; err.textContent = '';
    try { await api('POST', signup ? '/signup' : '/login', { email: f.email.value, password: f.password.value }); route(); } catch (x) { err.textContent = x.message; btn.disabled = false; }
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
