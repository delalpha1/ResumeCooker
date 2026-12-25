import { renderSheet, clean, plain, cleanStyle, DEFAULT_STYLE, educationBlocks, headerFrom, safeUrl, own, widths, escapeHtml as e, FONTS, THEMES, DEPARTMENTS, PAGE } from './shared/render.js';
import * as store from './store.js';
import { LOGO, LOGO_BYTES, toast, download, fileName, recentColours, addRecent } from './ui.js';
import { copyText, locate, mergeNotes, readShared, reviewRequest } from './share.js';
import { toDocx } from './docx.js';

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
  ['Skills row', '1fr 3fr 1fr 3fr', ['t', '', 't', ''], (d) => ({ ...grid(1, 4, { tint: [0, 2], left: [1, 3] }), cols: [d.style.labelW, 50 - d.style.labelW, d.style.labelW, 50 - d.style.labelW].map((c) => Math.max(1, c)), rows: [['Languages', '', 'Tools', '']] })],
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
    <div class="fit" id="fit"><span></span><i><u></u></i></div><button id="fitbtn" title="Tighten spacing, then text size, until it fits">Fit to one page</button><button id="share">Get feedback</button><button id="word">Word / Docs</button><button class="main" id="pdf">Download PDF</button></div>
  <div class="tools" role="toolbar" aria-label="Formatting">
    <button data-u="undo" title="Undo (Ctrl+Z)">↶</button><button data-u="redo" title="Redo (Ctrl+Y)">↷</button><span class="bar-sep"></span>
    <button data-x="bold" title="Bold (Ctrl+B)"><b>B</b></button><button data-x="italic" title="Italic (Ctrl+I)"><i>I</i></button><button data-x="underline" title="Underline (Ctrl+U)"><u>U</u></button>
    <button data-x="superscript" title="Superscript">x<sup>2</sup></button><button data-x="subscript" title="Subscript">x<sub>2</sub></button><button data-x="removeFormat" title="Clear formatting">Clear</button><span class="bar-sep"></span>
    <select id="fs" aria-label="Size of selected text" title="Size of the selected text"><option value="">Text size</option>${[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12, 13, 14, 16, 18].map((n) => `<option>${n}</option>`).join('')}</select>
    <span class="popwrap"><button id="color" aria-haspopup="true" aria-expanded="false" title="Colour of the selected text"><b>A</b></button><span class="pop" id="colors" hidden></span></span>
    <button id="link">Link</button><button id="note" title="Adds a numbered footnote at the bottom of the page">Footnote</button><span class="bar-sep"></span>
    <button id="details">Edit my details</button>
    <select id="zoom" aria-label="Zoom"><option value="fit">Fit width</option><option value="0.3">90%</option><option value="0.3333">100%</option><option value="0.4167">125%</option><option value="0.5">150%</option></select>
  </div>
  <aside class="side l"><h3>Add a box</h3><div class="pal">${PALETTE.map(([n, c, cells], i) => `<button data-add="${i}">${n}<span class="pv" aria-hidden="true" style="grid-template-columns:${c}">${cells.map((k) => `<s class="${k}"></s>`).join('')}</span></button>`).join('')}</div></aside>
  <div class="desk"><div class="zoom"><div class="sheet"></div><div class="endline"><span>End of page</span></div><div class="drop"></div>
    <div class="float" role="toolbar" aria-label="Selected box"><button data-f="role" title="Add another role in this organisation">+ Role</button><button class="grip" draggable="true" title="Drag to move">⠿</button><button data-f="up" title="Move up">↑</button><button data-f="down" title="Move down">↓</button><button data-f="dup" title="Duplicate">⧉</button><button data-f="del" class="danger" title="Delete box">✕</button></div></div></div>
  <aside class="side r"><section id="review" hidden></section><section id="box"></section><section id="style"></section><section><h3>Before you submit</h3><ul class="checks" id="checks"></ul></section></aside>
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
    place(); measure(); comments(); showFormat();
  }
  function used() { // points used, from the same layout that prints
    const { margin, topGap } = data.style;
    return sheet.querySelector('.content').offsetHeight / 4 + (topGap ?? margin) + Math.min(margin, 6);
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
    const b = data.blocks[sel], grip = (x, kind, i) => {
      const g = document.createElement('div'); g.className = 'colgrip'; g.title = 'Drag to resize';
      g.style.cssText = `left:${x - w.left}px;top:${r.top - w.top}px;height:${r.height}px`;
      g.onpointerdown = (ev) => dragCol(ev, g, kind, i); wrap.append(g);
    };
    const labels = [...el.querySelectorAll('.label')], side = (l) => l && l.getBoundingClientRect().right;
    if (b.type === 'group') { grip(side(labels[0]), 'gw'); const k = el.querySelector('.kids .label'); if (k) grip(side(k), 'w'); } else if (labels[0]) grip(side(labels[0]), 'w');
    if (b.type === 'table') [...el.querySelector('.tc').parentNode.children].slice(1).forEach((c, i) => grip(c.getBoundingClientRect().left, 'col', i));
  }
  function dragCol(ev, g, kind, i) {
    ev.preventDefault(); snap(); g.classList.add('on'); g.setPointerCapture(ev.pointerId);
    const b = data.blocks[sel], x0 = ev.clientX, left0 = parseFloat(g.style.left), wl = wrap.getBoundingClientRect().left;
    const wd = widths(data.style, b), px = (pt) => pt * 4 * scale, W = px(wd.W), w0 = (wd.lw / wd.W) * 100, gw0 = (wd.gw / wd.W) * 100;
    const c0 = b.cols?.slice(), sum = c0?.reduce((a, x) => a + x, 0), tw = kind === 'col' && px(b.side == null ? wd.W : wd.W - wd.lw);
    // Dividers of the other boxes, so this one can be lined up with them.
    const edges = [...new Set([...sheet.querySelectorAll('.block:not(.sel) .cell + .cell')].map((c) => c.getBoundingClientRect().left - wl))];
    g.onpointermove = (m) => {
      let x = left0 + m.clientX - x0; const near = edges.reduce((n, q) => (Math.abs(q - x) < Math.abs((n ?? 1e9) - x) ? q : n), null);
      const hit = near != null && Math.abs(near - x) < 6; if (hit) x = near;
      let d = x - left0;
      const held = (lo, v, hi) => { const u = Math.max(lo, Math.min(hi, v)); return +u.toFixed(3); };
      if (kind === 'col') {
        const min = sum * 0.05, k = Math.max(min - c0[i], Math.min(c0[i + 1] - min, (d / tw) * sum));
        b.cols[i] = +(c0[i] + k).toFixed(3); b.cols[i + 1] = +(c0[i + 1] - k).toFixed(3); d = (k / sum) * tw;
      } else if (kind === 'w') { b.w = held(b.type === 'group' ? gw0 + 4 : 6, w0 + (d / W) * 100, 70); d = ((b.w - w0) / 100) * W; if (Math.abs(b.w - data.style.labelW) < 0.1) delete b.w; } else { b.gw = held(2, gw0 + (d / W) * 100, Math.min(40, w0 - 4)); d = ((b.gw - gw0) / 100) * W; }
      g.style.left = `${left0 + d}px`; g.classList.toggle('snap', hit && Math.abs(left0 + d - near) < 1);
      sheet.innerHTML = renderSheet(data, { edit: true, logo: LOGO }).html; sheet.querySelector(`[data-b="${sel}"]`).classList.add('sel');
    };
    g.onpointerup = g.onpointercancel = () => { draw(null); panels(); };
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
        data.blocks[sel] = { ...own(b), type: 'group', label: named ? org.replace(/<\/?b>/g, '') : 'Organisation', vert: true, kids: [{ ...b, label: named ? rest.join('<br>').replace(/^(?!<)[^<]+/, '<b>$&</b>') : b.label ?? ROLE }, newEntry(ROLE)] };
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
    if (ev.target.closest('.hd img')) { ev.preventDefault(); putCaret('header.l1', 'end'); }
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
  // Marks the selected words with the browser's own command, then swaps its tag for ours.
  let lastCaret = null;
  function markText(cmd, value, tag, attr, css) {
    const c = saveCaret() ?? (lastCaret?.p === focus ? lastCaret : null);
    if (c && !selRange()) putCaret(c.p, c.a, c.b);
    const el = wholeIfNone(); if (!el) return;
    document.execCommand('styleWithCSS', false, false); document.execCommand(cmd, false, value);
    el.querySelectorAll(tag).forEach((f) => {
      f.querySelectorAll(`span[data-${attr}]`).forEach((x) => x.replaceWith(...x.childNodes));
      const v = css(f); if (v == null) return f.replaceWith(...f.childNodes);
      const s = document.createElement('span'); s.dataset[attr] = v; s.append(...f.childNodes); f.replaceWith(s);
    });
    snap(); commit(el); draw(c);
  }
  $('#fs').onchange = (ev) => { const n = ev.target.value; ev.target.value = ''; if (n) markText('fontSize', '7', 'font[size="7"]', 'fs', () => n); };
  const toHex = (rgb) => `#${(rgb.match(/\d+/g) ?? [0, 0, 0]).slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
  const colorText = (v) => {
    markText('foreColor', '#010203', 'font[color="#010203"]', 'c', (f) => v ?? (f.parentElement.closest('span[data-c]') ? toHex(getComputedStyle(f.closest('.ed')).color) : null));
    if (v) addRecent(v);
  };

  // Shows the size, colour and style of whatever is selected.
  let nowColour = '#000000';
  function showFormat() {
    const el = active(), r = selRange(), nodes = [], fs = $('#fs');
    if (el) { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (!r || r.collapsed ? !r || n === r.startContainer : r.intersectsNode(n) && !(n === r.endContainer && !r.endOffset) && !(n === r.startContainer && r.startOffset === n.length)) nodes.push(n.parentElement); }
    if (el && !nodes.length) nodes.push(el);
    const one = (f) => { const v = [...new Set(nodes.map(f))]; return v.length > 1 ? 'Mixed' : v[0]; };
    const size = one((n) => +(parseFloat(getComputedStyle(n.closest(':not(sup, sub)')).fontSize) / 4).toFixed(1)), colour = one((n) => toHex(getComputedStyle(n).color));
    fs.options[0].textContent = !el ? 'Text size' : size === 'Mixed' ? 'Mixed sizes' : `Size ${size} pt`; fs.value = '';
    nowColour = el ? colour : null;
    $('#color').style.setProperty('--c', !el ? '#000' : colour === 'Mixed' ? 'linear-gradient(90deg,#c00,#00c)' : colour);
    $('#color').title = el ? `Text colour: ${colour === 'Mixed' ? 'mixed' : colour}` : 'Colour of the selected text';
    for (const x of ['bold', 'italic', 'underline']) tools.querySelector(`[data-x=${x}]`).classList.toggle('on', !!r && document.queryCommandState(x));
  }
  const onSelect = () => { if (dead) return; const c = saveCaret(); if (c) lastCaret = c; if (c || !active()) showFormat(); };
  document.addEventListener('selectionchange', onSelect);
  const chip = (c, name, more = '') => `<button type="button" class="chip" ${more} data-c="${c}" style="background:${c}" title="${name ?? c}" aria-label="${name ?? c}"></button>`;
  function showColours(open) {
    const p = $('#colors'); p.hidden = !open; $('#color').setAttribute('aria-expanded', open); if (!open) return;
    const hex = nowColour && nowColour !== 'Mixed' ? nowColour : null, rec = recentColours();
    p.innerHTML = `<span class="now">${hex ? `<i style="background:${hex}"></i>Now: ${hex}` : nowColour ? 'Now: mixed colours' : 'Select some text first'}</span><button type="button" data-auto>Normal colour</button>
      <small>Page colours</small><span class="sw">${[['#000000', 'Black'], [data.style.bar.toUpperCase(), 'Heading colour'], ['#0563C1', 'Link blue'], ['#595959', 'Grey'], ['#C00000', 'Red'], ['#1C7A45', 'Green']].map(([c, n]) => chip(c, `${n} ${c}`)).join('')}</span>
      ${rec.length ? `<small>Recently used</small><span class="sw">${rec.map((c) => chip(c)).join('')}</span>` : ''}<label class="fld"><span>Another colour</span><input type="color" value="${hex ?? '#000000'}"></label>`;
    p.querySelector('input').onchange = (ev) => { showColours(false); colorText(ev.target.value.toUpperCase()); };
  }
  $('#color').onclick = () => showColours($('#colors').hidden);
  $('#colors').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; showColours(false); colorText(b.dataset.c ?? null); };
  const shut = (ev) => { if (!ev.target.closest('.popwrap')) showColours(false); };
  addEventListener('pointerdown', shut);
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
  const range = (k, name, lo, hi, step, unit = ' pt', v = data.style[k]) => `<label class="fld"><span>${name}</span><output>${v}${unit}</output><input type="range" data-s="${k}" data-unit="${unit}" min="${lo}" max="${hi}" step="${step}" value="${v}"></label>`;
  function panels() {
    const box = $('#box'); box.innerHTML = '<h3>Selected box</h3><div class="opts"></div>';
    const o = box.lastChild, b = data.blocks[sel], p = at();
    if (!b && focus?.startsWith('header')) {
      const keys = ['nameSize', 'instSize', 'logoSize', 'topGap', 'headGap'], s = data.style;
      box.innerHTML = `<h3>Top of the page</h3>${range('nameSize', 'Name line size', 9, 26, 0.5)}${range('instSize', 'Institute line size', 7, 20, 0.5)}${range('logoSize', 'Logo size', 20, 70, 1)}${range('topGap', 'Space above the name and logo', 0, 60, 1, ' pt', s.topGap ?? s.margin)}${range('headGap', 'Space below the name and logo', 0, 30, 1)}`;
      if (keys.some((k) => s[k] !== DEFAULT_STYLE[k])) box.append(btn('Use default sizes and spacing', () => { change(() => keys.forEach((k) => { s[k] = DEFAULT_STYLE[k]; })); }));
      return;
    }
    if (!b) { box.innerHTML = '<h3>Selected box</h3><p class="hint">Click a box to see its options, or click your name to change the sizes and spacing at the top.</p>'; return; }
    const add = (...x) => o.append(btn(...x)), mine = own(b), titled = b.type === 'group' || b.label != null || b.side != null;
    const slide = (k, name, lo, hi, v) => `<label class="fld"><span>${name}</span><output>${+v.toFixed(2)}</output><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="0.05" value="${v}"></label>`;
    const more = document.createElement('div'); more.className = 'own'; more.innerHTML = slide('lh', 'Line spacing in this box', 0.7, 2, mine.lh ?? data.style.lh) + (titled ? slide('tlh', b.type === 'group' ? 'Line spacing of the organisation name' : 'Line spacing of the left title', 0.5, 2, mine.tlh ?? mine.lh ?? data.style.lh) : '');
    const opts = document.createElement('div'); opts.className = 'opts'; more.append(opts); box.append(more);
    if (mine.lh || mine.tlh) opts.append(btn('Use page line spacing', () => { change(() => { delete b.lh; delete b.tlh; }); }));
    if (mine.w || mine.gw) opts.append(btn('Use page column width', () => { change(() => { delete b.w; delete b.gw; }); }));
    if (mine.w) opts.append(btn('Use this width in all boxes', () => { change(() => { data.style.labelW = cleanStyle({ labelW: Math.round(b.w * 10) / 10 }).labelW; data.blocks.forEach((x) => delete x.w); }); stylePanel(); }));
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
  $('#box').addEventListener('input', (ev) => {
    const i = ev.target, b = data.blocks[sel]; if (!i.dataset.k || !b) return;
    snap(`box.${sel}.${i.dataset.k}`); b[i.dataset.k] = +i.value; i.previousElementSibling.textContent = i.value; draw(null);
  });
  $('#box').addEventListener('change', (ev) => { if (ev.target.dataset.k || ev.target.dataset.s) panels(); });
  function stylePanel() {
    const s = data.style, el = $('#style');
    const same = (t) => t.bar.toUpperCase() === s.bar.toUpperCase() && t.tint.toUpperCase() === s.tint.toUpperCase(), rec = recentColours();
    const pick = (k, name) => `<label class="fld"><span>${name}<small class="hex">${s[k].toUpperCase()}</small></span><input type="color" data-s="${k}" value="${s[k]}"></label>${rec.length ? `<div class="sw rec" role="group" aria-label="Recently used, ${name}"><small>Recent</small>${rec.map((c) => chip(c, null, `data-k="${k}"`)).join('')}</div>` : ''}`;
    el.innerHTML = `<h3>Whole page</h3><p class="hint">Colours: <b>${THEMES.find(same)?.name ?? 'Your own'}</b></p><div class="sw">${THEMES.map((t, i) => `<button data-t="${i}" class="${same(t) ? 'on' : ''}" aria-pressed="${same(t)}" title="${t.name}" aria-label="${t.name} colours" style="background:linear-gradient(${t.bar} 55%, ${t.tint} 55%)"></button>`).join('')}</div>
      ${pick('bar', 'Heading colour')}${pick('tint', 'Shading colour')}
      <details class="fonts"><summary>Font: <b style="font-family:${e(FONTS[s.font].css)}">${FONTS[s.font].name}</b></summary><div>${Object.entries(FONTS).map(([k, f]) => `<button type="button" data-font="${k}" class="${k === s.font ? 'on' : ''}" aria-pressed="${k === s.font}" style="font-family:${e(f.css)}">${f.name}</button>`).join('')}</div></details>
      ${range('size', 'Text size', 7, 13, 0.5)}${range('barSize', 'Heading size', 7, 16, 0.5)}${range('lh', 'Line spacing', 1, 1.6, 0.05, '')}${range('pad', 'Space inside boxes', 0, 5, 0.25)}${range('labelW', 'Left column width', 10, 50, 1, '%')}${range('margin', 'Page margin', 6, 40, 1)}${range('line', 'Line thickness', 0.25, 1.5, 0.25)}
      <label class="fld"><span>Bullet</span><select data-s="bullet"><option value="disc">Large dot</option><option value="small">Small dot</option><option value="ring">Open circle</option></select></label>
      <label class="fld"><span>Heading position</span><select data-s="barAlign"><option value="center">Centre</option><option value="left">Left</option></select></label>
      <label class="fld"><span>Show box lines</span><input type="checkbox" data-s="lines" ${s.lines ? 'checked' : ''}></label>
      <label class="fld"><span>Notes line at the bottom</span><input type="checkbox" id="notes" ${data.notes != null ? 'checked' : ''}></label>`;
    el.querySelector('[data-s=bullet]').value = s.bullet; el.querySelector('[data-s=barAlign]').value = s.barAlign;
  }
  const setStyle = (ev) => {
    const i = ev.target, k = i.dataset.s; if (!k) return;
    snap(`style.${k}`); data.style[k] = i.type === 'range' ? +i.value : i.type === 'checkbox' ? i.checked : i.value;
    if (i.type === 'range') i.previousElementSibling.textContent = i.value + i.dataset.unit;
    if (i.type === 'color') i.parentNode.querySelector('.hex').textContent = i.value.toUpperCase();
    draw(null);
  };
  $('#style').addEventListener('input', setStyle); $('#box').addEventListener('input', setStyle);
  $('#style').addEventListener('change', (ev) => { if (ev.target.id === 'notes') change(() => { data.notes = ev.target.checked ? '' : null; }); });
  $('#style').addEventListener('change', (ev) => { if (ev.target.type === 'color') { addRecent(ev.target.value); stylePanel(); } });
  $('#style').addEventListener('click', (ev) => {
    const b = ev.target.closest('button'), t = THEMES[b?.dataset.t]; if (!b) return;
    change(() => { if (t) { data.style.bar = t.bar; data.style.tint = t.tint; } else if (b.dataset.font) data.style.font = b.dataset.font; else if (b.dataset.k) data.style[b.dataset.k] = b.dataset.c; });
    stylePanel();
  });

  /* ---- feedback from a reviewer ---- */
  function comments() {
    const box = $('#review'), all = data.review ?? []; box.hidden = !all.length; if (!all.length) return;
    const fields = [...sheet.querySelectorAll('.ed')].map((x) => x.dataset.p);
    box.innerHTML = `<h3>Feedback (${all.length})</h3>${all.map((n, i) => {
      const p = locate(n, fields, (q) => get(data, q) ?? ''); if (p) field(p).classList.add('noted');
      return `<div class="cm" data-n="${i}" data-at="${p ?? ''}">${n.by ? `<b>${e(n.by)}</b>` : ''}<q>${e(plain(n.q) || 'Empty line')}</q>${n.s != null ? `<span><b>Change to:</b> ${e(plain(n.s)) || '(remove this text)'}</span>` : ''}${n.text ? `<span>${e(n.text)}</span>` : ''}${p ? '' : '<small>You have changed this text since.</small>'}
        <div class="opts">${n.s != null && p ? '<button data-do="yes" class="main">Accept</button>' : ''}<button data-do="no">${n.s != null ? 'Dismiss' : 'Done'}</button>${p ? '<button data-do="go">Show</button>' : ''}</div></div>`;
    }).join('')}`;
  }
  $('#review').addEventListener('click', (ev) => {
    const c = ev.target.closest('.cm'), a = ev.target.closest('button')?.dataset.do; if (!a) return;
    const n = data.review[c.dataset.n], p = c.dataset.at;
    if (a === 'go') { putCaret(p, 'end'); return field(p).scrollIntoView({ block: 'center' }); }
    change(() => { if (a === 'yes') set(data, p, clean(n.s)); data.review = data.review.filter((x) => x !== n); });
  });
  async function takeReply(text) {
    const got = await readShared(text);
    if (got?.kind !== 'reply') throw new Error('That is not a feedback reply. Ask your reviewer to press “Send feedback back”.');
    if (got.id !== rec.id) throw new Error(`That feedback is for another resume, “${got.title}”.`);
    if (!got.notes.length) throw new Error('That reply has no comments in it.');
    dlg.close(); change(() => { data.review = mergeNotes(data.review, got.notes); }); $('.side.r').scrollTop = 0; toast('Feedback added on the right');
  }
  $('#share').onclick = async () => {
    save(); const out = await reviewRequest(rec.id, title, data);
    dlg.innerHTML = `<form><h2>Get feedback</h2><p>Send this link to someone. They can comment and suggest changes without an account, then send a reply back to you.</p><input name="link" readonly aria-label="Link for your reviewer" value="${e(out.link)}">
      <p class="hint">Anyone with this link can read your resume. It shows the resume as it is now, not later edits. If the link does not open for them, send the file and ask them to use “Import file” on the website.</p><div class="row2"><button type="button" data-file>Download file</button><button type="button" class="main" data-copy>Copy link</button></div>
      <h2>Got a reply?</h2><label>Paste the reply link<input name="reply" autocomplete="off"></label><p class="err" role="alert"></p><input type="file" name="rf" accept=".json,application/json" hidden><div class="row2"><button type="button" data-no>Close</button><button type="button" data-pick>Choose reply file</button><button>Add feedback</button></div></form>`;
    const f = dlg.firstChild.elements, tryIt = (t) => takeReply(t).catch((x) => { dlg.querySelector('.err').textContent = x.message; });
    dlg.querySelector('[data-no]').onclick = () => dlg.close(); dlg.querySelector('[data-copy]').onclick = () => copyText(f.link);
    dlg.querySelector('[data-file]').onclick = () => download(`${fileName(`Review ${title}`)}.json`, out.file);
    dlg.querySelector('[data-pick]').onclick = () => f.rf.click(); f.rf.onchange = async () => { if (f.rf.files[0]) tryIt(await f.rf.files[0].text()); };
    dlg.firstChild.onsubmit = (ev) => { ev.preventDefault(); if (f.reply.value.trim()) tryIt(f.reply.value); };
    dlg.showModal(); dlg.querySelector('[data-copy]').focus();
  };
  $('#word').onclick = () => {
    dlg.innerHTML = `<form><h2>Open in Word or Google Docs</h2><p>This saves your resume as a Word file.</p><ol><li><b>Word:</b> open the downloaded file.</li><li><b>Google Docs:</b> upload the file to Google Drive, then open it with Google Docs.</li></ol><p class="hint">Check the layout before you submit from there. Google Docs may show sideways organisation names the normal way up. Changes made there do not come back here.</p><div class="row2"><button type="button" data-no>Cancel</button><button class="main">Download Word file</button></div></form>`;
    dlg.querySelector('[data-no]').onclick = () => dlg.close();
    dlg.firstChild.onsubmit = (ev) => { ev.preventDefault(); dlg.close(); download(`${fileName(`${data.details?.roll ?? ''} ${title}`)}.docx`, toDocx(data, LOGO_BYTES)); };
    dlg.showModal(); dlg.querySelector('.main').focus();
  };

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
    removeEventListener('beforeunload', leave); document.removeEventListener('selectionchange', onSelect); removeEventListener('pointerdown', shut); removeEventListener('resize', onResize); removeEventListener('keydown', keys);
    save(); dead = true; clearTimeout(timer);
  };
}
