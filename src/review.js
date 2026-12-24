// What a reviewer sees after opening a feedback link: the resume, with comments and suggested edits.
import { PAGE, clean, escapeHtml as e, plain, renderSheet } from './shared/render.js';
import { copyText, reviewReply } from './share.js';
import { LOGO, download, fileName, toast } from './ui.js';

const get = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);

export function openReview(root, { id, title, data }) {
  const KEY = `resumecooker:review:${id}`; let notes = {}, cur = null, dead = false;
  const orig = (p) => clean(get(data, p) ?? '');
  try { for (const [p, n] of Object.entries(JSON.parse(sessionStorage.getItem(KEY)) ?? {})) if (typeof get(data, p) === 'string' && orig(p) === n.q) notes[p] = n; } catch { /* start fresh */ }
  root.innerHTML = `<div class="rv"><div class="top"><b>ResumeCooker</b><span class="hint">Reviewing “${e(title)}”</span><span class="sp"></span><button class="main" id="send">Send feedback back</button></div>
    <div class="desk"><div class="zoom"><div class="sheet"></div></div></div><aside class="side r"><section id="one"></section><section id="all"></section></aside><dialog id="dlg"></dialog></div>`;
  const $ = (s) => root.querySelector(s), sheet = $('.sheet'), wrap = $('.zoom'), desk = $('.desk'), dlg = $('#dlg');
  const field = (p) => sheet.querySelector(`[data-p="${CSS.escape(p)}"]`);
  const used = () => Object.values(notes).filter((n) => n.text?.trim() || n.s != null);
  const short = (h) => { const t = plain(h); return t.length > 90 ? `${t.slice(0, 90)}…` : t || 'Empty line'; };
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(notes)); } catch { /* still in memory */ } };
  const note = (p) => (notes[p] ??= { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, p, q: orig(p), text: '' });

  const { html, css } = renderSheet(data, { edit: true, logo: LOGO });
  sheet.style.cssText = css; sheet.innerHTML = html;
  Object.values(notes).forEach((n) => { if (n.s != null && field(n.p)) field(n.p).innerHTML = n.s; });
  const size = () => { const k = Math.min(0.5, (desk.clientWidth - (innerWidth < 760 ? 16 : 62)) / (PAGE.w * 4)); wrap.style.width = `${PAGE.w * 4 * k}px`; wrap.style.height = `${Math.max(PAGE.h * 4, sheet.scrollHeight) * k}px`; sheet.style.transform = `scale(${k})`; };

  function list() {
    sheet.querySelectorAll('.noted').forEach((x) => x.classList.remove('noted')); const u = used();
    u.forEach((n) => field(n.p)?.classList.add('noted'));
    $('#all').innerHTML = `<h3>Your feedback (${u.length})</h3>${u.map((n) => `<button class="cm" data-go="${e(n.p)}"><q>${e(short(n.q))}</q>${n.s != null ? `<span><b>Change to:</b> ${e(short(n.s))}</span>` : ''}${n.text ? `<span>${e(n.text)}</span>` : ''}</button>`).join('') || '<p class="hint">Nothing yet.</p>'}`;
  }
  function one() {
    if (!cur) { $('#one').innerHTML = '<h3>How to review</h3><p class="hint">Click any text on the resume. Change the words to suggest an edit, or write a comment here. The original is not changed until its owner accepts.</p>'; return; }
    const n = notes[cur];
    $('#one').innerHTML = `<h3>Comment on this text</h3><div class="cm"><q>${e(short(orig(cur)))}</q></div><textarea id="text" rows="4" maxlength="2000" aria-label="Your comment" placeholder="Write a comment">${e(n?.text)}</textarea>${n?.s != null ? '<button id="undo">Undo my edit to this text</button>' : ''}`;
    $('#text').oninput = (ev) => { note(cur).text = ev.target.value; keep(); list(); };
    if ($('#undo')) $('#undo').onclick = () => { delete notes[cur].s; field(cur).innerHTML = orig(cur); keep(); one(); list(); };
  }
  sheet.addEventListener('focusin', (ev) => { const p = ev.target.closest('.ed')?.dataset.p; if (p && p !== cur) { cur = p; one(); } });
  sheet.addEventListener('input', (ev) => {
    const el = ev.target.closest('.ed'), p = el.dataset.p, had = notes[p]?.s != null, now = clean(el.innerHTML === '<br>' ? '' : el.innerHTML);
    if (now === orig(p)) { if (notes[p]) delete notes[p].s; } else note(p).s = now;
    keep(); list(); if (had !== (notes[p]?.s != null)) one();
  });
  sheet.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); toast('To suggest a new line, write it as a comment'); } });
  sheet.addEventListener('paste', (ev) => { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); });
  sheet.addEventListener('drop', (ev) => ev.preventDefault());
  sheet.addEventListener('click', (ev) => { if (ev.target.closest('a')) ev.preventDefault(); });
  $('#all').onclick = (ev) => { const p = ev.target.closest('[data-go]')?.dataset.go; if (p) { field(p)?.focus(); field(p)?.scrollIntoView({ block: 'center' }); } };

  $('#send').onclick = () => {
    if (!used().length) return toast('Click some text and add a comment or an edit first');
    dlg.innerHTML = `<form><h2>Send your feedback back</h2><label>Your name <small>(optional)</small><input name="by" maxlength="60" autocomplete="name"></label><p>Send this link or file to the person who shared the resume with you.</p><input name="link" readonly aria-label="Reply link"><div class="row2"><button type="button" data-no>Close</button><button type="button" data-file>Download file</button><button type="button" class="main" data-copy>Copy link</button></div></form>`;
    const f = dlg.firstChild.elements; let out;
    const make = async () => { out = await reviewReply(id, title, f.by.value.trim(), used().map((n) => ({ ...n, text: n.text.trim() }))); f.link.value = out.link; };
    f.by.oninput = make; make(); dlg.firstChild.onsubmit = (ev) => ev.preventDefault();
    dlg.querySelector('[data-no]').onclick = () => dlg.close();
    dlg.querySelector('[data-copy]').onclick = () => copyText(f.link);
    dlg.querySelector('[data-file]').onclick = () => out && download(`${fileName(`Feedback ${title}`)}.json`, out.file);
    dlg.showModal();
  };
  addEventListener('resize', size); size(); one(); list(); document.fonts.ready.then(() => !dead && size());
  return () => { dead = true; removeEventListener('resize', size); };
}
