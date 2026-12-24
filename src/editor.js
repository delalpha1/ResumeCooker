import { renderSheet, clean, plain, cleanStyle, educationBlocks, headerFrom, safeUrl, escapeHtml as e, FONTS, THEMES, DEPARTMENTS, PAGE } from './shared/render.js';
import * as store from './store.js';
import { LOGO, toast, fileName } from './ui.js';

const B = (h = '') => ({ t: 'b', h }), S = (h = '') => ({ t: 's', h });
const TITLE = '<b>Organisation</b><br>Role<br><i>(Mon ’YY – Mon ’YY)</i>';
const ROLE = '<b>Role</b><br><i><span data-fs="8">(Mon ’YY – Mon ’YY)</span></i>';
const SAMPLE = /\bOrganisation\b\s+Role\b|\bMon ’YY\b/;
const newEntry = (label = TITLE) => ({ type: 'entry', label, lines: [B(), B(), B()] });
const grid = (r, c, more = {}) => ({ type: 'table', cols: Array(c).fill(100 / c), rows: Array.from({ length: r }, () => Array(c).fill('')), ...more });

// [name, preview columns, preview cells (d dark, t tinted, blank white), what it adds]
const PALETTE = [
  ['Section heading', '1fr', ['d'], () => ({ type: 'bar', t: '' })],
  ['Role with points', '1fr 4fr', ['t', ''], () => newEntry()],
  ['Role with summary line', '1fr 4fr', ['t', 't', 't', ''], () => ({ ...newEntry(), lines: [S(), B(), B(), B()] }), 'span'],
  ['Several roles, one organisation', '1fr 2fr 7fr', ['t', 't', '', 't', 't', ''], () => ({ type: 'group', label: 'Organisation', vert: true, kids: [newEntry(ROLE), newEntry(ROLE)] }), 'span3'],
  ['Points, full width', '1fr', [''], () => ({ type: 'entry', label: null, lines: [B(), B(), B()] })],
  ['Points with year', '6fr 1fr', ['', ''], () => ({ type: 'entry', label: null, lines: [B(), B(), B()].map((l) => ({ ...l, r: '' })) })],
  ['Highlight strip', '1fr 1fr 1fr', ['t', 't', 't'], () => grid(1, 3, { fill: true })],
  ['Course grid', '1fr 1fr 1fr', ['', '', '', '', '', ''], () => grid(2, 3)],
  ['Course grid with title', '1fr 1fr 1fr 1fr', ['t', '', '', '', 't', '', '', ''], () => grid(2, 3, { side: '<b>Courses</b>' }), 'span4'],
  ['Skills row', '1fr 3fr 1fr 3fr', ['t', '', 't', ''], () => ({ ...grid(1, 4, { tint: [0, 2], left: [1, 3] }), cols: [17, 33, 17, 33], rows: [['Languages', '', 'Tools', '']] })],
  ['Project title row', '1fr', ['t', ''], () => ({ type: 'entry', label: null, lines: [{ t: 's', h: '<b><span class="ni">Project name</span></b>', r: 'Mon ’YY' }, B(), B()] })],
  ['Education table', '2fr 3fr 1fr 1fr', ['t', 't', 't', 't', '', '', '', ''], (d) => educationBlocks(d.details?.dept)[1]],
  ['Blank table', '1fr 1fr', ['', '', '', ''], () => grid(2, 2)],
  ['Text line', '1fr', [''], () => ({ type: 'entry', label: null, lines: [{ t: 'p', h: '' }] })],
];

const get = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
const set = (o, p, v) => { const k = p.split('.'), last = k.pop(); k.reduce((x, y) => (x[y] ??= {}), o)[last] = v; };
const clone = (v) => JSON.parse(JSON.stringify(v));

export function openEditor(root, rec, lastDetails) {
  let data = rec.data, title = rec.title, rev = rec.rev;
  data.fn ??= {}; data.style = cleanStyle(data.style);
  let sel = null, focus = null, scale = 0.35, zoomMode = 'fit', full = 0;
  const undo = [], redo = []; let lastSnap = { key: '', at: 0 };
  let dirty = false, timer = 0, stuck = false, dead = false;

  root.innerHTML = `<div class="ed-app">
  <div class="top"><button id="back">← My resumes</button><input id="title" aria-label="Resume name" maxlength="80"><span class="hint" id="state">Saved in this browser</span><span class="sp"></span>
    <div class="fit" id="fit"><span></span><i><u></u></i></div><button id="fitbtn" title="Tighten spacing, then text size, until it fits">Fit to one page</button><button class="main" id="pdf">Download PDF</button></div>
  <div class="tools" role="toolbar" aria-label="Formatting">
    <button data-u="undo" title="Undo (Ctrl+Z)">↶</button><button data-u="redo" title="Redo (Ctrl+Y)">↷</button><span class="bar-sep"></span>
    <button data-x="bold" title="Bold (Ctrl+B)"><b>B</b></button><button data-x="italic" title="Italic (Ctrl+I)"><i>I</i></button><button data-x="underline" title="Underline (Ctrl+U)"><u>U</u></button>
    <button data-x="superscript" title="Superscript">x<sup>2</sup></button><button data-x="subscript" title="Subscript">x<sub>2</sub></button><button data-x="removeFormat" title="Clear formatting">Clear</button><span class="bar-sep"></span>
    <select id="fs" aria-label="Size of selected text"><option value="">Text size</option>${[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12, 13, 14, 16, 18].map((n) => `<option>${n}</option>`).join('')}</select>
    <button id="link">Link</button><button id="note" title="Adds a numbered footnote at the bottom of the page">Footnote</button><span class="bar-sep"></span>
    <button id="details">Edit my details</button>
    <select id="zoom" aria-label="Zoom"><option value="fit">Fit width</option><option value="0.3">90%</option><option value="0.3333">100%</option><option value="0.4167">125%</option><option value="0.5">150%</option></select>
  </div>
  <aside class="side l"><h3>Add a box</h3><div class="pal">${PALETTE.map(([n, c, cells], i) => `<button data-add="${i}">${n}<span class="pv" aria-hidden="true" style="grid-template-columns:${c}">${cells.map((k) => `<s class="${k}"></s>`).join('')}</span></button>`).join('')}</div></aside>
  <div class="desk"><div class="zoom"><div class="sheet"></div><div class="endline"><span>End of page</span></div><div class="drop"></div>
    <div class="float" role="toolbar" aria-label="Selected box"><button data-f="role" title="Add another role in this organisation">+ Role</button><button class="grip" draggable="true" title="Drag to move">⠿</button><button data-f="up" title="Move up">↑</button><button data-f="down" title="Move down">↓</button><button data-f="dup" title="Duplicate">⧉</button><button data-f="del" class="danger" title="Delete box">✕</button></div></div></div>
  <aside class="side r"><section id="box"></section><section id="style"></section><section><h3>Before you submit</h3><ul class="checks" id="checks"></ul></section></aside>
  <dialog id="dlg"></dialog></div>`;
  const $ = (s) => root.querySelector(s);
  const sheet = $('.zoom .sheet'), wrap = $('.zoom'), desk = $('.desk'), float = $('.float'), dlg = $('#dlg');
  $('#title').value = title;

  /* ---- saving ---- */
  const state = (t) => { if (!dead) $('#state').textContent = t; };
  const changed = () => { dirty = true; state('Saving…'); clearTimeout(timer); timer = setTimeout(save, 800); };
  function save() {
    clearTimeout(timer);
    if (!dirty || stuck) return !stuck;
    try { rev = store.save(rec.id, { title, data, rev }).rev; dirty = false; state('Saved in this browser'); return true; } catch (x) {
      state('Not saved'); toast(x.message, 10000);
      if (x.code === 'conflict') stuck = true;
      return false;
    }
  }
  const leave = (ev) => { if (!save()) ev.preventDefault(); };
  addEventListener('beforeunload', leave);

  /* ---- history ---- */
  function snap(key = '') {
    const now = Date.now();
    if (!key || key !== lastSnap.key || now - lastSnap.at > 1500) { undo.push(JSON.stringify(data)); if (undo.length > 150) undo.shift(); }
    redo.length = 0; lastSnap = { key, at: now }; changed();
  }
  function travel(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(data)); data = JSON.parse(from.pop()); lastSnap.key = '';
    if (sel >= data.blocks.length) sel = null;
    changed(); draw(); panels(); stylePanel();
  }

  /* ---- caret ---- */
  const field = (p) => p && sheet.querySelector(`[data-p="${CSS.escape(p)}"]`);
  const active = () => field(focus);
  function offsetOf(el, node, off) {
    const r = document.createRange(); r.selectNodeContents(el); r.setEnd(node, off);
    const f = r.cloneContents(); return f.textContent.length + f.querySelectorAll('br').length;
  }
  function selRange() {
    const s = getSelection(), el = active();
    return s.rangeCount && el?.contains(s.anchorNode) && el.contains(s.focusNode) ? s.getRangeAt(0) : null;
  }
  function saveCaret() { const r = selRange(), el = active(); return r && { p: focus, a: offsetOf(el, r.startContainer, r.startOffset), b: offsetOf(el, r.endContainer, r.endOffset) }; }
  function spot(el, n) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_ALL); let x;
    while ((x = w.nextNode())) {
      if (x.nodeType === 3) { if (n <= x.length) return [x, n]; n -= x.length; } else if (x.nodeName === 'BR') { if (n === 0) return [x.parentNode, [...x.parentNode.childNodes].indexOf(x)]; n--; }
    }
    return [el, el.childNodes.length];
  }
  function putCaret(p, a = 0, b = a) {
    const el = field(p); if (!el) return;
    focus = p; el.focus({ preventScroll: true });
    const len = el.textContent.length + el.querySelectorAll('br').length;
    if (a === 'end') a = b = len;
    const r = document.createRange(); r.setStart(...spot(el, a)); r.setEnd(...spot(el, b));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    el.scrollIntoView({ block: 'nearest' });
  }

  /* ---- drawing ---- */
  function draw(caret) {
    const c = caret === undefined ? saveCaret() : caret;
    const { html, css } = renderSheet(data, { edit: true, logo: LOGO });
    sheet.style.cssText = css; sheet.innerHTML = html;
    if (c) putCaret(c.p, c.a, c.b);
    place(); measure();
  }
  function used() { // points used, from the same layout that prints
    const pad = data.style.margin * 4;
    return (sheet.querySelector('.content').offsetHeight + pad + Math.min(pad, 24)) / 4;
  }
  function measure() {
    full = used() / PAGE.h;
    // Text that is wider than its box would be cut off too.
    const pc = Math.round(full * 100), over = full > 1.0005;
    $('#fit').classList.toggle('full', over);
    $('#fit span').textContent = over ? `Over one page by ${Math.max(1, pc - 100)}%` : `Page ${Math.min(pc, 100)}% full`;
    $('#fit u').style.width = `${Math.min(100, pc)}%`;
    wrap.classList.toggle('over', over);
    wrap.style.height = `${Math.max(PAGE.h * 4, over ? used() * 4 : 0) * scale}px`;
    $('.endline').style.top = `${PAGE.h * 4 * scale}px`;
    checks();
  }
  function zoom() {
    scale = zoomMode === 'fit' ? Math.min(0.5, Math.max(0.2, (desk.clientWidth - 62) / (PAGE.w * 4))) : +zoomMode;
    sheet.style.transform = ''; wrap.style.width = `${PAGE.w * 4 * scale}px`;
    sheet.style.setProperty('transform', `scale(${scale})`); place(); measure();
  }
  function place() {
    sheet.style.setProperty('transform', `scale(${scale})`);
    sheet.querySelectorAll('.block.sel').forEach((x) => x.classList.remove('sel'));
    wrap.querySelectorAll('.colgrip').forEach((x) => x.remove());
    const el = sel != null && sheet.querySelector(`[data-b="${sel}"]`);
    float.style.display = el ? 'flex' : 'none';
    if (!el) return;
    el.classList.add('sel');
    float.querySelector('[data-f=role]').hidden = !(data.blocks[sel].type === 'group' || data.blocks[sel].label != null);
    const w = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
    const up = r.top - w.top - float.offsetHeight - 3;
    float.style.top = `${up > 0 ? up : r.bottom - w.top + 3}px`; float.style.right = '4px';
    const b = data.blocks[sel];
    if (b.type === 'table') [...el.querySelector('.tc').parentNode.children].slice(1).forEach((c, i) => {
      const g = document.createElement('div'); g.className = 'colgrip'; g.title = 'Drag to resize columns';
      g.style.cssText = `left:${c.getBoundingClientRect().left - w.left}px;top:${r.top - w.top}px;height:${r.height}px`;
      g.onpointerdown = (ev) => dragCol(ev, g, i, c.parentNode.getBoundingClientRect().width);
      wrap.append(g);
    });
  }
  function dragCol(ev, g, i, width) {
    ev.preventDefault(); snap(); g.classList.add('on'); g.setPointerCapture(ev.pointerId);
    const b = data.blocks[sel], c0 = b.cols.slice(), sum = c0.reduce((a, x) => a + x, 0), x0 = ev.clientX, left0 = parseFloat(g.style.left);
    g.onpointermove = (m) => {
      const min = sum * 0.05, d = Math.max(min - c0[i], Math.min(c0[i + 1] - min, ((m.clientX - x0) / width) * sum));
      b.cols[i] = +(c0[i] + d).toFixed(2); b.cols[i + 1] = +(c0[i + 1] - d).toFixed(2);
      g.style.left = `${left0 + (d / sum) * width}px`;
      const tpl = b.cols.map((c) => `minmax(0,${c}fr)`).join(' ');
      sheet.querySelectorAll(`[data-b="${sel}"] .row`).forEach((r) => { if (r.firstElementChild.classList.contains('tc')) r.style.gridTemplateColumns = tpl; });
    };
    g.onpointerup = g.onpointercancel = () => draw();
  }

  /* ---- where the cursor is ---- */
  function at() {
    const k = (focus ?? '').split('.');
    if (k[0] !== 'blocks') return {};
    const b = data.blocks[+k[1]]; if (!b) return {};
    let host = b, path = `blocks.${k[1]}`, rest = k.slice(2), kid = null;
    if (rest[0] === 'kids') { kid = +rest[1]; host = b.kids[kid]; path += `.kids.${kid}`; rest = rest.slice(2); }
    return { i: +k[1], b, host, path, kid, line: rest[0] === 'lines' ? +rest[1] : null, part: rest[2], row: rest[0] === 'rows' ? +rest[1] : null, col: rest[0] === 'rows' ? +rest[2] : null };
  }
  const change = (fn, caret) => { snap(); fn(); draw(caret === undefined ? null : caret); panels(); };
  const firstField = (i) => sheet.querySelector(`[data-b="${i}"] .ed`)?.dataset.p;
  function addBlock(make) {
    const i = sel == null ? data.blocks.length : sel + 1;
    change(() => { data.blocks.splice(i, 0, ...[make(data)].flat()); sel = i; focus = null; });
    putCaret(firstField(i), 'end');
  }

  // Adds a role below the one being edited. A box with a single role becomes a group, keeping its organisation name.
  function addRole() {
    const b = data.blocks[sel], p = at(), one = b.type === 'entry';
    const k = one ? 0 : p.i === sel && p.kid != null ? p.kid : b.kids.length - 1;
    change(() => {
      if (one) {
        const [org, ...rest] = (b.label ?? '').split('<br>'), named = plain(org) && plain(rest.join(' ')) && (org.match(/<\w/g) ?? []).length === (org.match(/<\//g) ?? []).length;
        data.blocks[sel] = { type: 'group', label: named ? org.replace(/<\/?b>/g, '') : 'Organisation', vert: true, kids: [{ ...b, label: named ? rest.join('<br>').replace(/^(?!<)[^<]+/, '<b>$&</b>') : b.label ?? ROLE }, newEntry(ROLE)] };
      } else b.kids.splice(k + 1, 0, newEntry(ROLE));
    });
    putCaret(`blocks.${sel}.kids.${k + 1}.lines.0.h`, 0);
  }

  /* ---- typing ---- */
  function commit(el) { set(data, el.dataset.p, clean(el.innerHTML)); }
  sheet.addEventListener('focusin', (ev) => {
    const el = ev.target.closest('.ed'); if (!el) return;
    focus = el.dataset.p;
    const i = el.closest('.block')?.dataset.b ?? null, n = i == null ? null : +i;
    if (n !== sel) { sel = n; place(); }
    panels();
  });
  sheet.addEventListener('pointerdown', (ev) => {
    const i = ev.target.closest('.block')?.dataset.b;
    if (i != null && !ev.target.closest('.ed')) { sel = +i; focus = null; place(); panels(); }
  });
  desk.addEventListener('pointerdown', (ev) => { if (ev.target === desk || ev.target === wrap) { sel = null; focus = null; getSelection().removeAllRanges(); place(); panels(); } });
  const fnCount = (h) => (h.match(/data-fn=/g) ?? []).length;
  sheet.addEventListener('input', (ev) => {
    const el = ev.target.closest('.ed'); if (!el) return;
    if (el.innerHTML === '<br>') el.innerHTML = '';
    const before = String(get(data, el.dataset.p) ?? ''), now = clean(el.innerHTML);
    if (before === now) return;
    snap(el.dataset.p); set(data, el.dataset.p, now);
    if (fnCount(before) !== fnCount(now)) draw(); else { place(); measure(); }
  });
  const htmlOf = (r) => { const d = document.createElement('div'); d.append(r.cloneContents()); return clean(d.innerHTML); };
  sheet.addEventListener('keydown', (ev) => {
    const el = ev.target.closest('.ed'); if (!el || ev.isComposing) return;
    const p = at(), r = selRange(); if (!r) return;
    const inLine = p.line != null && p.part === 'h';
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (inLine && !ev.shiftKey) {
        const a = r.cloneRange(), z = r.cloneRange();
        a.selectNodeContents(el); a.setEnd(r.startContainer, r.startOffset); z.selectNodeContents(el); z.setStart(r.endContainer, r.endOffset);
        const L = p.host.lines, cur = L[p.line], h1 = htmlOf(a), h2 = htmlOf(z);
        const next = { t: cur.t === 's' ? 'b' : cur.t, h: h2 }; if (cur.r != null && cur.t !== 's') next.r = '';
        change(() => { cur.h = h1; L.splice(p.line + 1, 0, next); }, { p: `${p.path}.lines.${p.line + 1}.h`, a: 0, b: 0 });
      } else if (p.host || el.dataset.p.startsWith('header') === false) { if (!/\.t$|^fn/.test(el.dataset.p)) document.execCommand('insertLineBreak'); }
    } else if (ev.key === 'Backspace' && inLine && r.collapsed && offsetOf(el, r.startContainer, r.startOffset) === 0) {
      const L = p.host.lines;
      if (p.line > 0) {
        ev.preventDefault();
        const prev = field(`${p.path}.lines.${p.line - 1}.h`), n = prev.textContent.length + prev.querySelectorAll('br').length;
        change(() => { L[p.line - 1].h += L[p.line].h; L.splice(p.line, 1); }, { p: `${p.path}.lines.${p.line - 1}.h`, a: n, b: n });
      } else if (L.length > 1 && !plain(L[0].h)) { ev.preventDefault(); change(() => L.shift(), { p: `${p.path}.lines.0.h`, a: 0, b: 0 }); }
    } else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && !ev.shiftKey && !ev.ctrlKey && !el.closest('.vert')) {
      const c = r.getClientRects()[0] ?? el.getBoundingClientRect(), box = el.getBoundingClientRect(), down = ev.key === 'ArrowDown';
      if (down ? box.bottom - c.bottom < c.height * 0.6 : c.top - box.top < c.height * 0.6) {
        const all = [...sheet.querySelectorAll('.ed')], next = all[all.indexOf(el) + (down ? 1 : -1)];
        if (next) { ev.preventDefault(); putCaret(next.dataset.p, down ? 0 : 'end'); }
      }
    }
  });
  sheet.addEventListener('paste', (ev) => {
    const el = ev.target.closest('.ed'), r = selRange(); if (!el || !r) return;
    ev.preventDefault();
    const strip = (h) => h.replace(/^((?:<[^>]+>|\s|&nbsp;)*)(?:[•●▪◦○·\-–*]|o(?=(?:\s|&nbsp;)))(?:\s|&nbsp;)+/, '$1').trim();
    const raw = ev.clipboardData.getData('text/html');
    let parts = [];
    if (raw) {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      const leaf = [...doc.body.querySelectorAll('p,li,div,h1,h2,h3,h4,td')].filter((x) => !x.querySelector('p,li,div,td') && x.textContent.trim());
      parts = (leaf.length ? leaf : [doc.body]).map((x) => clean(x.innerHTML.replace(/\s*\n\s*/g, ' ')));
    } else parts = ev.clipboardData.getData('text/plain').split(/\r?\n/).filter((x) => x.trim()).map(e);
    parts = parts.map((h) => (parts.length > 1 ? strip(h) : h)).filter((h) => plain(h));
    if (!parts.length) return;
    const p = at();
    document.execCommand('insertHTML', false, p.line != null && p.part === 'h' ? parts[0] : parts.join(/\.t$|^fn/.test(el.dataset.p) ? ' ' : '<br>'));
    commit(el);
    if (parts.length > 1 && p.line != null && p.part === 'h') {
      const cur = p.host.lines[p.line], more = parts.slice(1).map((h) => (cur.r != null ? { t: 'b', h, r: '' } : { t: cur.t === 's' ? 'b' : cur.t, h }));
      change(() => p.host.lines.splice(p.line + 1, 0, ...more)); putCaret(`${p.path}.lines.${p.line + more.length}.h`, 'end');
    } else measure();
  });
  sheet.addEventListener('drop', (ev) => { if (dragging == null) ev.preventDefault(); });
  sheet.addEventListener('click', (ev) => { const a = ev.target.closest('a'); if (a) { ev.preventDefault(); if (ev.ctrlKey || ev.metaKey) open(a.href, '_blank', 'noopener'); } });
  const keys = (ev) => {
    if (dlg.open || !(ev.ctrlKey || ev.metaKey) || /^(INPUT|SELECT)$/.test(ev.target.tagName)) return;
    const k = ev.key.toLowerCase();
    if (k === 'z' || k === 'y') { ev.preventDefault(); k === 'y' || ev.shiftKey ? travel(redo, undo) : travel(undo, redo); }
    if (k === 's') { ev.preventDefault(); save(); }
  };
  addEventListener('keydown', keys);

  /* ---- formatting ---- */
  function wholeIfNone() {
    const el = active(); if (!el) { toast('Click into some text first'); return null; }
    let r = selRange();
    if (!r) { el.focus(); r = document.createRange(); r.selectNodeContents(el); }
    if (r.collapsed) { r = document.createRange(); r.selectNodeContents(el); }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return el;
  }
  const tools = $('.tools');
  tools.addEventListener('mousedown', (ev) => { if (ev.target.closest('button')) ev.preventDefault(); });
  tools.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.u) return b.dataset.u === 'undo' ? travel(undo, redo) : travel(redo, undo);
    if (b.dataset.x) {
      if (!active() || !selRange()) return toast('Click into some text first');
      document.execCommand('styleWithCSS', false, false);
      if (b.dataset.x === 'removeFormat') { const el = wholeIfNone(); document.execCommand('removeFormat'); el.querySelectorAll('span').forEach((x) => x.replaceWith(...x.childNodes)); el.dispatchEvent(new InputEvent('input', { bubbles: true })); } else document.execCommand(b.dataset.x);
    }
  });
  $('#fs').onchange = (ev) => {
    const n = ev.target.value; ev.target.value = ''; if (!n) return;
    const c = saveCaret(), el = wholeIfNone(); if (!el) return;
    document.execCommand('styleWithCSS', false, false); document.execCommand('fontSize', false, '7');
    el.querySelectorAll('font[size="7"]').forEach((f) => {
      f.querySelectorAll('span[data-fs]').forEach((x) => x.replaceWith(...x.childNodes));
      const s = document.createElement('span'); s.dataset.fs = n; s.style.fontSize = `calc(var(--pt)*${n})`; s.append(...f.childNodes); f.replaceWith(s);
    });
    snap(); commit(el); draw(c);
  };
  function ask(html, onOk) {
    dlg.innerHTML = `<form method="dialog">${html}<p class="err" role="alert"></p><div class="row2"><button type="button" data-no>Cancel</button><button class="main">Save</button></div></form>`;
    const f = dlg.firstChild; f.querySelector('[data-no]').onclick = () => dlg.close();
    f.onsubmit = (ev) => { ev.preventDefault(); const msg = onOk(f); if (msg) f.querySelector('.err').textContent = msg; else dlg.close(); };
    dlg.showModal();
  }
  $('#link').onclick = () => {
    const c = saveCaret(), el = active(); if (!c || c.a === c.b) return toast('Select the words you want to link first');
    const near = getSelection().getRangeAt(0).startContainer.parentElement.closest('a');
    ask(`<h2>Add a link</h2><label>Web address<input name="u" value="${e(near?.getAttribute('href') ?? '')}" placeholder="https://github.com/…"><small>Leave empty to remove the link.</small></label>`, (f) => {
      const v = f.u.value.trim(), u = safeUrl(v); if (v && !u) return 'That does not look like a web address';
      dlg.close(); putCaret(c.p, c.a, c.b);
      if (u) document.execCommand('createLink', false, u); else document.execCommand('unlink');
      snap(); commit(field(c.p) ?? el); draw(c);
    });
  };
  $('#note').onclick = () => {
    const c = saveCaret(); if (!c || /^fn|^notes/.test(c.p)) return toast('Click just after the word that needs a footnote');
    putCaret(c.p, c.b); const id = `n${Date.now().toString(36)}`;
    document.execCommand('insertHTML', false, `<sup data-fn="${id}" contenteditable="false">0</sup>`);
    const el = field(c.p); if (el && !el.querySelector(`[data-fn="${id}"]`)) { const s = document.createElement('sup'); s.dataset.fn = id; const r = document.createRange(); r.setStart(...spot(el, c.b)); r.insertNode(s); }
    commit(field(c.p)); data.fn[id] ??= ''; draw(null); putCaret(`fn.${id}`, 0);
  };

  /* ---- details form ---- */
  function askDetails() {
    const d = data.details ?? lastDetails ?? {}, first = !data.details;
    ask(`<h2>${first ? 'Your details' : 'Edit my details'}</h2><p class="hint">These fill in the top of your resume. IITM does not allow an email, phone number or address there.</p>
      <label>Full name, as on your institute ID card<input name="name" value="${e(d.name)}" required maxlength="80" autocomplete="name"></label>
      <div class="two"><label>Roll number<input name="roll" value="${e(d.roll)}" required maxlength="12" placeholder="AB24B001"></label>
      <label>PR number <small>(optional)</small><input name="pr" value="${e(d.pr)}" maxlength="30" placeholder="PR/00/XX/00/000"></label></div>
      <label>Department<select name="dept" required><option value="">Choose your department</option>${DEPARTMENTS.map((x) => `<option ${x === d.dept ? 'selected' : ''}>${e(x)}</option>`).join('')}</select></label>
      <label>GitHub link <small>(optional)</small><input name="github" value="${e(d.github)}" placeholder="github.com/yourname"></label>
      <label>LinkedIn link <small>(optional)</small><input name="linkedin" value="${e(d.linkedin)}" placeholder="linkedin.com/in/yourname"></label>`, (f) => {
      const v = Object.fromEntries(['name', 'roll', 'pr', 'dept', 'github', 'linkedin'].map((k) => [k, f[k].value.trim()]));
      v.roll = v.roll.toUpperCase();
      if (!/^[A-Z]{2}\d{2}[A-Z]\d{3}$/.test(v.roll)) return 'Check the roll number. It should look like AB24B001.';
      for (const [k, host] of [['github', 'github.com'], ['linkedin', 'linkedin.com']]) if (v[k]) {
        const u = safeUrl(v[k]); if (!u || !new RegExp(`(^|\\.)${host.replace('.', '\\.')}$`).test(new URL(u).hostname)) return `The ${k === 'github' ? 'GitHub' : 'LinkedIn'} link should start with ${host}`; v[k] = u;
      }
      change(() => { data.details = v; data.header = headerFrom(v); if (first && !data.blocks.length) data.blocks.push(...educationBlocks(v.dept)); });
    });
  }
  $('#details').onclick = askDetails;

  /* ---- side panels ---- */
  const btn = (label, fn, on) => { const b = document.createElement('button'); b.textContent = label; if (on != null) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } b.onmousedown = (ev) => ev.preventDefault(); b.onclick = fn; return b; };
  function panels() {
    const box = $('#box'); box.innerHTML = '<h3>Selected box</h3><div class="opts"></div>';
    const o = box.lastChild, b = data.blocks[sel], p = at();
    if (!b) { box.innerHTML = '<h3>Selected box</h3><p class="hint">Click a box on the page to see its options.</p>'; return; }
    const add = (...x) => o.append(btn(...x));
    const host = p.i === sel ? p.host : b, path = p.i === sel ? p.path : `blocks.${sel}`;
    if (b.type === 'table') {
      const r = p.i === sel && p.row != null ? p.row : b.rows.length - 1, c = p.i === sel && p.col != null ? p.col : b.cols.length - 1;
      const go = (R, C) => ({ p: `blocks.${sel}.rows.${R}.${C}`, a: 0, b: 0 });
      const shift = (list, d) => (list ?? []).filter((x) => d > 0 || x !== c).map((x) => (d > 0 ? (x > c ? x + 1 : x) : x > c ? x - 1 : x));
      add('+ Row', () => change(() => { b.rows.splice(r + 1, 0, b.cols.map(() => '')); b.ph?.splice(r + 1, 0, []); }, go(r + 1, 0)));
      add('+ Column', () => b.cols.length < 8 && change(() => { const w = b.cols.reduce((x, y) => x + y, 0) / b.cols.length; b.cols.splice(c + 1, 0, w); b.rows.forEach((x) => x.splice(c + 1, 0, '')); b.ph?.forEach((x) => x.length && x.splice(c + 1, 0, '')); b.tint = shift(b.tint, 1); b.left = shift(b.left, 1); }, go(r, c + 1)));
      if (b.rows.length > 1) add('Remove row', () => change(() => { b.rows.splice(r, 1); b.ph?.splice(r, 1); }, go(Math.min(r, b.rows.length - 2), c)));
      if (b.cols.length > 1) add('Remove column', () => change(() => { b.cols.splice(c, 1); b.rows.forEach((x) => x.splice(c, 1)); b.ph?.forEach((x) => x.splice(c, 1)); b.tint = shift(b.tint, -1); b.left = shift(b.left, -1); }, go(r, Math.min(c, b.cols.length - 2))));
      const flip = (k) => () => change(() => { const s = new Set(b[k] ?? []); s.has(c) ? s.delete(c) : s.add(c); b[k] = [...s]; }, go(r, c));
      add('Heading row', () => change(() => { b.head = !b.head; }), !!b.head);
      add('Shade all', () => change(() => { b.fill = !b.fill; }), !!b.fill);
      add('Shade column', flip('tint'), !!b.tint?.includes(c));
      add('Left align column', flip('left'), !!b.left?.includes(c));
      add('Title on left', () => change(() => { b.side = b.side == null ? '<b>Title</b>' : null; }), b.side != null);
      add('Even columns', () => change(() => { b.cols = b.cols.map(() => 100 / b.cols.length); }));
    } else if (b.type !== 'bar') {
      if (host.lines) {
        const L = host.lines, n = p.i === sel && p.line != null ? p.line : L.length - 1, cur = L[n], go = (i) => ({ p: `${path}.lines.${i}.h`, a: 0, b: 0 }), yr = L.some((l) => l.r != null);
        add('+ Point', () => change(() => L.splice(n + 1, 0, yr && cur.t !== 's' ? { ...B(), r: '' } : B()), go(n + 1)));
        add('+ Shaded line', () => change(() => L.splice(cur?.t === 'b' && n === 0 ? 0 : n + 1, 0, S()), go(cur?.t === 'b' && n === 0 ? 0 : n + 1)));
        if (L.length > 1) { add('Remove line', () => change(() => L.splice(n, 1), go(Math.max(0, n - 1)))); }
        if (n > 0) add('Line up', () => change(() => L.splice(n - 1, 0, ...L.splice(n, 1)), go(n - 1)));
        if (n < L.length - 1) add('Line down', () => change(() => L.splice(n + 1, 0, ...L.splice(n, 1)), go(n + 1)));
        if (cur) {
          add('Bullet', () => change(() => { cur.t = cur.t === 'b' ? 'p' : 'b'; }, go(n)), cur.t === 'b');
          add('Shaded', () => change(() => { cur.t = cur.t === 's' ? 'b' : 's'; }, go(n)), cur.t === 's');
          add('Right-side text', () => change(() => { if (cur.r == null) cur.r = ''; else delete cur.r; }, go(n)), cur.r != null);
        }
        add('Title on left', () => change(() => { host.label = host.label == null ? TITLE : null; }), host.label != null);
      }
      if (b.type === 'entry') add('+ Role in this organisation', addRole);
      if (b.type === 'group') {
        const k = p.i === sel && p.kid != null ? p.kid : b.kids.length - 1;
        add('+ Role', addRole);
        if (b.kids.length > 1) add('Remove role', () => change(() => { b.kids.splice(k, 1); focus = null; }));
        if (k > 0) add('Role up', () => change(() => { b.kids.splice(k - 1, 0, ...b.kids.splice(k, 1)); focus = null; }));
        add('Vertical title', () => change(() => { b.vert = b.vert === false; }), b.vert !== false);
      }
    } else box.insertAdjacentHTML('beforeend', '<p class="hint">Type the section name. Colours are set below for the whole page.</p>');
  }
  function stylePanel() {
    const s = data.style, el = $('#style');
    const range = (k, name, lo, hi, step, unit = ' pt') => `<label class="fld"><span>${name}</span><output>${s[k]}${unit}</output><input type="range" data-s="${k}" data-unit="${unit}" min="${lo}" max="${hi}" step="${step}" value="${s[k]}"></label>`;
    el.innerHTML = `<h3>Whole page</h3><div class="sw">${THEMES.map((t, i) => `<button data-t="${i}" title="${t.name}" aria-label="${t.name} colours" style="background:linear-gradient(${t.bar} 55%, ${t.tint} 55%)"></button>`).join('')}</div>
      <label class="fld"><span>Heading colour</span><input type="color" data-s="bar" value="${s.bar}"></label><label class="fld"><span>Shading colour</span><input type="color" data-s="tint" value="${s.tint}"></label>
      <label class="fld"><span>Font</span><select data-s="font">${Object.entries(FONTS).map(([k, f]) => `<option value="${k}" ${k === s.font ? 'selected' : ''}>${f.name}</option>`).join('')}</select></label>
      ${range('size', 'Text size', 7, 13, 0.5)}${range('barSize', 'Heading size', 7, 16, 0.5)}${range('lh', 'Line spacing', 1, 1.6, 0.05, '')}${range('pad', 'Space inside boxes', 0, 5, 0.25)}${range('labelW', 'Left column width', 10, 35, 1, '%')}${range('margin', 'Page margin', 6, 40, 1)}${range('line', 'Line thickness', 0.25, 1.5, 0.25)}
      <label class="fld"><span>Bullet</span><select data-s="bullet"><option value="disc">Large dot</option><option value="small">Small dot</option><option value="ring">Open circle</option></select></label>
      <label class="fld"><span>Heading position</span><select data-s="barAlign"><option value="center">Centre</option><option value="left">Left</option></select></label>
      <label class="fld"><span>Show box lines</span><input type="checkbox" data-s="lines" ${s.lines ? 'checked' : ''}></label>
      <label class="fld"><span>Notes line at the bottom</span><input type="checkbox" id="notes" ${data.notes != null ? 'checked' : ''}></label>`;
    el.querySelector('[data-s=bullet]').value = s.bullet; el.querySelector('[data-s=barAlign]').value = s.barAlign;
  }
  $('#style').addEventListener('input', (ev) => {
    const i = ev.target, k = i.dataset.s; if (!k) return;
    snap(`style.${k}`); data.style[k] = i.type === 'range' ? +i.value : i.type === 'checkbox' ? i.checked : i.value;
    if (i.type === 'range') i.previousElementSibling.textContent = i.value + i.dataset.unit;
    draw(null);
  });
  $('#style').addEventListener('change', (ev) => { if (ev.target.id === 'notes') change(() => { data.notes = ev.target.checked ? '' : null; }); });
  $('#style').addEventListener('click', (ev) => { const t = THEMES[ev.target.dataset.t]; if (t) { change(() => { data.style.bar = t.bar; data.style.tint = t.tint; }); stylePanel(); } });

  function checks() {
    const all = []; const walk = (v, k) => { if (typeof v === 'string') all.push([k, plain(v)]); else if (v && typeof v === 'object') Object.entries(v).forEach(([x, y]) => x !== 'ph' && x !== 'type' && x !== 't' && walk(y, x)); };
    walk(data.blocks, ''); walk(data.header, ''); if (data.notes) walk(data.notes, '');
    data.blocks.forEach((b) => b.type === 'bar' && all.push(['bar', plain(b.t)]));
    const text = all.map((x) => x[1]).join('\n'), out = [];
    const empty = all.filter(([k, v]) => (k === 'h' || k === 'bar') && !v).length;
    const gaps = data.blocks.reduce((n, b) => n + (b.ph ?? []).reduce((m, r, i) => m + r.filter((p, c) => p && !plain(b.rows[i]?.[c])).length, 0), 0);
    if (gaps) out.push(`${gaps} education ${gaps === 1 ? 'box is' : 'boxes are'} still empty.`);
    if (full > 1.0005) out.push('Your resume must fit on one A4 page.');
    if (/[\w.+-]+@[\w-]+\.\w+/.test(text)) out.push('Remove the email address. IITM does not allow contact details.');
    if (/(?:\+91[\s-]?|\b)[6-9]\d{4}[\s-]?\d{5}\b/.test(text)) out.push('Remove the phone number. IITM does not allow contact details.');
    if (SAMPLE.test(text)) out.push('Replace the sample words, such as “Organisation” or “Mon ’YY”.');
    if (empty) out.push(`${empty} ${empty === 1 ? 'line is' : 'lines are'} still empty. Fill or remove ${empty === 1 ? 'it' : 'them'}.`);
    const ids = new Set([...JSON.stringify([data.blocks, data.header]).matchAll(/data-fn=\\"(\w+)/g)].map((m) => m[1]));
    if ([...ids].some((i) => !plain(data.fn[i]))) out.push('A footnote is missing its full form.');
    if (!data.details) out.push('Add your details.');
    $('#checks').innerHTML = out.map((x) => `<li>${e(x)}</li>`).join('') || '<li class="ok">No problems found</li>';
  }

  /* ---- box toolbar, palette, drag to move ---- */
  let dragging = null, dropAt = null;
  float.addEventListener('mousedown', (ev) => { if (!ev.target.closest('.grip')) ev.preventDefault(); });
  float.addEventListener('click', (ev) => {
    const f = ev.target.closest('button')?.dataset.f, B2 = data.blocks, i = sel; if (!f) return;
    if (f === 'role') addRole();
    if (f === 'up' && i > 0) change(() => { B2.splice(i - 1, 0, ...B2.splice(i, 1)); sel--; focus = null; });
    if (f === 'down' && i < B2.length - 1) change(() => { B2.splice(i + 1, 0, ...B2.splice(i, 1)); sel++; focus = null; });
    if (f === 'dup') change(() => { B2.splice(i + 1, 0, clone(B2[i])); sel++; focus = null; });
    if (f === 'del') { change(() => { B2.splice(i, 1); sel = B2.length ? Math.max(0, i - 1) : null; focus = null; }); toast('Box deleted. Press Ctrl+Z to bring it back.'); }
  });
  $('.grip').addEventListener('dragstart', (ev) => { dragging = sel; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', ''); });
  $('.grip').addEventListener('dragend', () => { dragging = null; $('.drop').style.display = 'none'; });
  desk.addEventListener('dragover', (ev) => {
    if (dragging == null) return; ev.preventDefault();
    const rs = [...sheet.querySelectorAll('.block')].map((x) => x.getBoundingClientRect()), t = wrap.getBoundingClientRect().top;
    dropAt = rs.findIndex((r) => ev.clientY < r.top + r.height / 2); if (dropAt < 0) dropAt = rs.length;
    const d = $('.drop'); d.style.display = 'block'; d.style.top = `${(dropAt < rs.length ? rs[dropAt].top : rs.at(-1).bottom) - t}px`;
  });
  desk.addEventListener('drop', (ev) => {
    if (dragging == null) return; ev.preventDefault();
    const from = dragging, to = dropAt > from ? dropAt - 1 : dropAt; dragging = null;
    if (to !== from) change(() => { data.blocks.splice(to, 0, ...data.blocks.splice(from, 1)); sel = to; focus = null; });
  });
  $('.pal').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) addBlock(PALETTE[b.dataset.add][3]); });

  /* ---- top bar ---- */
  $('#title').oninput = (ev) => { title = ev.target.value; changed(); };
  $('#zoom').onchange = (ev) => { zoomMode = ev.target.value; zoom(); };
  $('#back').onclick = () => { location.hash = ''; };
  $('#fitbtn').onclick = () => {
    if (full <= 1) return toast('It already fits on one page');
    snap(); const s = data.style, orig = { ...s };
    const steps = [() => s.pad > 0.25 && (s.pad = Math.max(0.25, s.pad - 0.25)), () => s.lh > 1.05 && (s.lh = +(s.lh - 0.05).toFixed(2)), () => s.margin > 8 && s.margin--, () => s.size > 8.5 && (s.size -= 0.5), () => s.barSize > s.size + 0.5 && (s.barSize -= 0.5)];
    for (const step of steps) while (full > 1 && step()) draw(null);
    if (full > 1) { data.style = orig; undo.pop(); draw(null); toast('There is too much text for one page, even at 8.5 pt. Shorten or remove some points.', 6000); } else toast('Now fits on one page. Press Ctrl+Z to go back.');
    stylePanel();
  };
  // Printing uses a clean copy of the page, for the button and for Ctrl+P alike.
  const paper = document.getElementById('paper'), pageTitle = document.title;
  const beforePrint = () => {
    const { html, css } = renderSheet(data, { logo: LOGO });
    paper.innerHTML = `<div class="sheet" style="${e(css)}">${html}</div>`;
    document.title = fileName(`${data.details?.roll ?? ''} ${title}`); // browsers suggest this as the file name
  };
  const afterPrint = () => { paper.innerHTML = ''; document.title = pageTitle; };
  addEventListener('beforeprint', beforePrint); addEventListener('afterprint', afterPrint);
  $('#pdf').onclick = () => {
    if (full > 1.0005) return toast('This is longer than one page. Press “Fit to one page” or shorten some points.', 5000);
    save();
    dlg.innerHTML = `<form><h2>Save your PDF</h2><p>Your browser's print window opens next.</p><ol><li>For the printer or destination, choose <b>Save as PDF</b>.</li><li>Leave paper size on <b>A4</b>, margins on <b>Default</b> and scale on <b>100</b> or <b>Default</b>.</li><li>Press <b>Save</b>.</li></ol><div class="row2"><button type="button" data-no>Cancel</button><button class="main">Continue</button></div></form>`;
    dlg.querySelector('[data-no]').onclick = () => dlg.close();
    dlg.firstChild.onsubmit = (ev) => { ev.preventDefault(); dlg.close(); document.fonts.ready.then(() => print()); };
    dlg.showModal(); dlg.querySelector('.main').focus();
  };

  const onResize = () => { if (zoomMode === 'fit') zoom(); else place(); };
  addEventListener('resize', onResize);
  draw(null); zoom(); panels(); stylePanel();
  document.fonts.ready.then(() => !dead && draw());
  document.fonts.addEventListener('loadingdone', () => { if (!dead) { place(); measure(); } });
  if (!data.details) askDetails();

  return () => {
    removeEventListener('beforeprint', beforePrint); removeEventListener('afterprint', afterPrint); afterPrint();
    removeEventListener('beforeunload', leave); removeEventListener('resize', onResize); removeEventListener('keydown', keys);
    save(); dead = true; clearTimeout(timer);
  };
}
