import { renderSheet, PAGE, escapeHtml as e } from './shared/render.js';
import { openEditor } from './editor.js';
import * as store from './store.js';
import { LOGO, toast, download, fileName } from './ui.js';

const app = document.getElementById('app');
let closeView = null;

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

function showDash() {
  const rs = store.list(), online = location.protocol.startsWith('http');
  app.innerHTML = `<div class="top"><img src="${LOGO}" alt=""><b>ResumeCooker</b><span class="sp"></span>
    ${online ? `<a class="btn" href="${e(location.pathname)}" download="ResumeCooker.html">Download for offline use</a>` : ''}<button id="import">Import file</button>${rs.length ? '<button id="all">Export all</button>' : ''}<input type="file" id="file" accept=".json,application/json" hidden></div>
  <main class="dash"><h1>Your resumes</h1><p class="note">Your resumes are saved only in this browser, on this computer. Nothing is uploaded. Export a file to keep a backup or to carry on from another computer. On a shared computer, export and then delete your resumes when you finish.</p>
  <div class="grid"><button class="new" id="new"><span>+</span>Create resume</button>
  ${rs.map((r) => { const s = renderSheet(r.data, { logo: LOGO }); return `<article class="card" data-id="${e(r.id)}"><div class="thumb" inert><div class="sheet" style="${e(s.css)}">${s.html}</div></div>
    <div class="meta"><h2>${e(r.title)}</h2><span class="hint">Edited ${ago(r.updated)}</span><div class="acts"><button data-a="open" class="main" aria-label="Open ${e(r.title)}">Open</button><button data-a="copy">Duplicate</button><button data-a="file">Export</button><button data-a="del" class="danger">Delete</button></div></div></article>`; }).join('')}</div></main>`;
  const size = () => app.querySelectorAll('.thumb').forEach((t) => { t.firstElementChild.style.transform = `scale(${t.clientWidth / (PAGE.w * 4)})`; });
  size(); addEventListener('resize', size); closeView = () => removeEventListener('resize', size);
  const go = (id) => { location.hash = `#/r/${id}`; };
  const act = (fn) => { try { fn(); } catch (x) { toast(x.message, 7000); } };
  const $ = (s) => app.querySelector(s);
  $('#new').onclick = () => act(() => {
    go(store.create(rs.length ? `Resume ${rs.length + 1}` : 'My resume').id);
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear this under pressure
  });
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    const text = await f.text();
    act(() => { const n = store.fromFile(text).length; route(); toast(n === 1 ? 'Resume imported' : `${n} resumes imported`); });
    ev.target.value = '';
  };
  if (rs.length) $('#all').onclick = () => download('ResumeCooker_backup.json', store.toFile(rs));
  app.querySelectorAll('.card').forEach((c) => c.addEventListener('click', (ev) => {
    const a = ev.target.closest('button')?.dataset.a ?? (ev.target.closest('.meta') ? null : 'open'), id = c.dataset.id, r = rs.find((x) => x.id === id);
    if (a === 'open') go(id);
    if (a === 'copy') act(() => { store.copy(id); route(); });
    if (a === 'file') download(`${fileName(`${r.data.details?.roll ?? ''} ${r.title}`)}.json`, store.toFile([r]));
    if (a === 'del' && confirm(`Delete "${r.title}"? This cannot be undone.`)) { store.remove(id); route(); }
  }));
}

function route() {
  closeView?.(); closeView = null;
  if (!store.works()) {
    app.innerHTML = '<main class="stop"><h1>This browser is not letting the page save</h1><p>Turn off private browsing or allow site data for this page, then reload. You can also try another browser, such as Chrome or Edge.</p></main>';
    return;
  }
  const id = /^#\/r\/(\w+)$/.exec(location.hash)?.[1];
  if (!id) return showDash();
  const r = store.get(id);
  if (!r) { toast('That resume was not found in this browser'); location.hash = ''; return; }
  closeView = openEditor(app, r, store.list().find((x) => x.id !== id && x.data.details)?.data.details);
}
addEventListener('hashchange', route);
route();
