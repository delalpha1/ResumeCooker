// Turns a resume (plain JSON) into HTML. The editor and the PDF export both use
// this file, so what a student sees is what gets printed.
// All text passes through clean(), which rebuilds markup from a small allowlist.

export const FONTS = {
  carlito: { name: 'Calibri style', css: "'Carlito', 'Calibri', sans-serif", word: 'Calibri' },
  arimo: { name: 'Arial style', css: "'Arimo', 'Arial', sans-serif", word: 'Arial' },
  tinos: { name: 'Times New Roman style', css: "'Tinos', 'Times New Roman', serif", word: 'Times New Roman' },
  caladea: { name: 'Cambria style', css: "'Caladea', 'Cambria', serif", word: 'Cambria' },
  gelasio: { name: 'Georgia style', css: "'Gelasio', 'Georgia', serif", word: 'Georgia' },
  lato: { name: 'Lato', css: "'Lato', sans-serif" },
  inter: { name: 'Inter', css: "'Inter', sans-serif" },
  'source-sans-3': { name: 'Source Sans', css: "'Source Sans 3', sans-serif", word: 'Source Sans 3' },
  'open-sans': { name: 'Open Sans', css: "'Open Sans', sans-serif" },
  roboto: { name: 'Roboto', css: "'Roboto', sans-serif" },
  'ibm-plex-sans': { name: 'IBM Plex Sans', css: "'IBM Plex Sans', sans-serif" },
  montserrat: { name: 'Montserrat', css: "'Montserrat', sans-serif" },
  poppins: { name: 'Poppins', css: "'Poppins', sans-serif" },
  'eb-garamond': { name: 'Garamond', css: "'EB Garamond', serif", word: 'EB Garamond' },
  'source-serif-4': { name: 'Source Serif', css: "'Source Serif 4', serif", word: 'Source Serif 4' },
};

export const THEMES = [
  { name: 'Default', bar: '#17365D', tint: '#DBE4F1' },
  { name: 'Navy', bar: '#002060', tint: '#E0E0E0' },
  { name: 'Blue', bar: '#1F497D', tint: '#DBE5F1' },
  { name: 'Royal blue', bar: '#2F5496', tint: '#C5D3EC' },
  { name: 'Teal', bar: '#1F6F85', tint: '#CDE8EE' },
  { name: 'Grey', bar: '#595959', tint: '#E7E6E6' },
  { name: 'Black', bar: '#2B2B2B', tint: '#E6E6E6' },
];

export const DEFAULT_STYLE = {
  font: 'carlito', size: 10, bar: '#17365D', tint: '#DBE4F1',
  line: 0.5, lh: 1.2, pad: 1, labelW: 17, margin: 12,
  barSize: 11, barAlign: 'center', bullet: 'disc', lines: true,
  nameSize: 13, instSize: 12, logoSize: 31,
  topGap: null, headGap: 4, // topGap: null means the same as the page margin
};

export const PAGE = { w: 595.28, h: 841.89 }; // A4 in points

const VOID_DROP = /^(script|style|title|template|iframe|object|svg|math)$/;
const esc = (s) => s.replace(/&(?!(?:#\d+|#x[\da-f]+|\w+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const plain = (h) => String(h ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();

export function safeUrl(u) {
  u = String(u ?? '').replace(/&amp;/g, '&').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) {
    if (/^[a-z][a-z\d+.-]*:/i.test(u)) return '';
    u = 'https://' + u;
  }
  try { const p = new URL(u); return p.hostname.includes('.') ? p.href : ''; } catch { return ''; }
}

const attr = (a, name) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(a);
  return m ? (m[1] ?? m[2] ?? m[3]) : '';
};

/** Rebuild inline HTML from an allowlist. ctx (optional) numbers footnotes in page order. */
export function clean(html, ctx) {
  const out = [], stack = [];
  let drop = null, fnDepth = 0;
  const re = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z\d]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi;
  for (const m of String(html ?? '').matchAll(re)) {
    const [tok, close, rawName, a = ''] = m;
    if (!rawName) {
      if (!drop && !fnDepth && !tok.startsWith('<!--')) out.push(esc(tok));
      continue;
    }
    const name = rawName.toLowerCase();
    if (drop) { if (close && name === drop) drop = null; continue; }
    if (VOID_DROP.test(name)) { if (!close && !/\/\s*$/.test(a)) drop = name; continue; }
    if (name === 'br') { if (!fnDepth) out.push('<br>'); continue; }
    if (close) {
      const at = stack.findLastIndex((s) => s.name === name);
      if (at < 0) continue;
      while (stack.length > at) { const s = stack.pop(); out.push(s.end); if (s.fn) fnDepth--; }
      continue;
    }
    if (fnDepth) continue;
    if (/\/\s*$/.test(a)) continue;
    let start = '', end = '', fn = false;
    const style = attr(a, 'style');
    if (name === 'b' || name === 'strong') [start, end] = /font-weight:\s*(normal|400)/.test(style) ? ['', ''] : ['<b>', '</b>'];
    else if (name === 'i' || name === 'em') [start, end] = ['<i>', '</i>'];
    else if (name === 'u' || name === 'sub') [start, end] = [`<${name}>`, `</${name}>`];
    else if (name === 'sup') {
      const id = attr(a, 'data-fn');
      if (/^[a-z\d]{1,12}$/.test(id)) {
        if (ctx && !ctx.fns.includes(id)) ctx.fns.push(id);
        start = `<sup data-fn="${id}" contenteditable="false">${ctx ? ctx.fns.indexOf(id) + 1 : ''}`;
        end = '</sup>'; fn = true;
      } else [start, end] = ['<sup>', '</sup>'];
    } else if (name === 'a') {
      const u = safeUrl(attr(a, 'href'));
      if (u) [start, end] = [`<a href="${escapeHtml(u)}" target="_blank" rel="noopener">`, '</a>'];
    } else if (name === 'span') {
      const fs = Number(attr(a, 'data-fs')), cls = attr(a, 'class');
      const color = attr(a, 'data-c').toUpperCase();
      if (/^#[\dA-F]{6}$/.test(color)) { start += `<span data-c="${color}" style="color:${color}">`; end = '</span>' + end; }
      const nb = /font-weight:\s*(normal|400)/.test(style) || /\bnb\b/.test(cls);
      const ni = /font-style:\s*normal/.test(style) || /\bni\b/.test(cls);
      const bold = /font-weight:\s*(bold|[6-9]00)/.test(style), ital = /font-style:\s*italic/.test(style);
      if (fs >= 5 && fs <= 30) { start += `<span data-fs="${fs}" style="font-size:calc(var(--pt)*${fs})">`; end = '</span>' + end; }
      if (nb || ni) { start += `<span class="${[nb && 'nb', ni && 'ni'].filter(Boolean).join(' ')}">`; end = '</span>' + end; }
      if (bold) { start += '<b>'; end = '</b>' + end; }
      if (ital) { start += '<i>'; end = '</i>' + end; }
    }
    if (start) out.push(start);
    if (fn) fnDepth++;
    stack.push({ name, end, fn });
  }
  while (stack.length) out.push(stack.pop().end);
  return out.join('');
}

const num = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : d);
const hex = (v, d) => (/^#[\da-f]{6}$/i.test(v) ? v : d);
export const arr = (v) => (Array.isArray(v) ? v : []);
export const inkOn = (c) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#000000' : '#FFFFFF';
};

export function cleanStyle(s = {}) {
  const d = DEFAULT_STYLE;
  return {
    font: Object.hasOwn(FONTS, s.font) ? s.font : d.font,
    size: num(s.size, 7, 13, d.size), bar: hex(s.bar, d.bar), tint: hex(s.tint, d.tint),
    line: num(s.line, 0.25, 1.5, d.line), lh: num(s.lh, 1, 1.6, d.lh), pad: num(s.pad, 0, 5, d.pad),
    labelW: num(s.labelW, 10, 50, d.labelW), margin: num(s.margin, 6, 40, d.margin),
    barSize: num(s.barSize, 7, 16, d.barSize), barAlign: s.barAlign === 'left' ? 'left' : 'center',
    bullet: ['disc', 'small', 'ring'].includes(s.bullet) ? s.bullet : d.bullet, lines: s.lines !== false,
    nameSize: num(s.nameSize, 9, 26, d.nameSize), instSize: num(s.instSize, 7, 20, d.instSize), logoSize: num(s.logoSize, 20, 70, d.logoSize),
    topGap: num(s.topGap, 0, 60, d.topGap), headGap: num(s.headGap, 0, 30, d.headGap),
  };
}

/** Settings a single box can have of its own: width of its left title, of its group title, and line spacing. */
export const own = (b) => Object.fromEntries([['w', 6, 70], ['gw', 2, 40], ['lh', 0.7, 2], ['tlh', 0.5, 2]].filter(([k]) => Number.isFinite(b?.[k])).map(([k, lo, hi]) => [k, num(b[k], lo, hi)]));

/** Widths in points, shared by the page and the Word file. Dividers of different boxes line up when their widths are equal. */
export function widths(st, b) {
  const line = st.lines ? st.line : 0, W = PAGE.w - 2 * st.margin - 2 * line, o = own(b);
  const lw = (W * (o.w ?? st.labelW)) / 100;
  const gw = Math.min(lw - 12, o.gw != null ? (W * o.gw) / 100 : b?.vert !== false ? st.size * 1.9 : lw * 0.45);
  return { W, lw, gw, line };
}

/** @returns {{html:string, css:string}} sheet contents, and the inline style for the .sheet element */
export function renderSheet(data, { edit = false, logo = '/iitm-logo.png' } = {}) {
  const st = cleanStyle(data.style), ctx = { fns: [] };
  const ed = (path, html, cls = '', ph = '') => {
    const h = clean(html, ctx);
    return edit
      ? `<div class="ed ${cls}" data-p="${path}" contenteditable="true" spellcheck="true" role="textbox" aria-label="${escapeHtml(ph || 'Text')}" data-ph="${escapeHtml(ph)}">${h}</div>`
      : `<div class="ed ${cls}">${h}</div>`;
  };
  const pt = (n) => `calc(var(--pt)*${+n.toFixed(3)})`;

  const lines = (list, path) => arr(list).map((l, i) => {
    const t = ['b', 's', 'p'].includes(l?.t) ? l.t : 'b';
    const ph = t === 's' ? 'One-line summary of the role or project' : t === 'b' ? 'Type a point. Press Enter for the next one' : 'Type here';
    return `<div class="ln ${t}">${ed(`${path}.${i}.h`, l?.h, 'grow', ph)}${l?.r != null ? ed(`${path}.${i}.r`, l.r, 'right', 'Year') : ''}</div>`;
  }).join('');

  const entry = (e, path, labelPt, tl = '') => {
    const body = `<div class="cell lines">${lines(e?.lines, `${path}.lines`)}</div>`;
    if (e?.label == null) return `<div class="row" style="grid-template-columns:minmax(0,1fr)">${body}</div>`;
    return `<div class="row" style="grid-template-columns:${pt(labelPt)} minmax(0,1fr)"><div class="cell label tint"${tl}>${ed(`${path}.label`, e.label, '', 'Title')}</div>${body}</div>`;
  };

  const block = (b, i) => {
    const p = `blocks.${i}`, { lw, gw, line } = widths(st, b), o = own(b), tl = o.tlh ? ` style="--lh:${o.tlh};line-height:${o.tlh}"` : '';
    let inner = '';
    if (b?.type === 'bar') inner = `<div class="bar">${ed(`${p}.t`, b.t, '', 'SECTION NAME')}</div>`;
    else if (b?.type === 'entry') inner = entry(b, p, lw, tl);
    else if (b?.type === 'group') {
      inner = `<div class="row" style="grid-template-columns:${pt(gw)} minmax(0,1fr)"><div class="cell label tint ${b.vert !== false ? 'vert' : ''}"${tl}>${ed(`${p}.label`, b.label, '', 'Group')}</div><div class="cell kids">${arr(b.kids).map((k, j) => entry(k, `${p}.kids.${j}`, lw - gw - line)).join('')}</div></div>`;
    } else if (b?.type === 'table') {
      const cols = arr(b.cols).map((c) => num(c, 1, 1000, 10));
      const tpl = cols.map((c) => `minmax(0,${c}fr)`).join(' ');
      const rows = arr(b.rows).map((r, ri) => {
        const head = b.head && ri === 0;
        return `<div class="row" style="grid-template-columns:${tpl}">${cols.map((_, c) => {
          const tint = head || b.fill || arr(b.tint).includes(c);
          return `<div class="cell tc ${tint ? 'tint' : ''} ${head || arr(b.tint).includes(c) ? 'strong' : ''} ${arr(b.left).includes(c) && !head ? 'l' : ''}">${ed(`${p}.rows.${ri}.${c}`, arr(r)[c], '', arr(arr(b.ph)[ri])[c] || '')}</div>`;
        }).join('')}</div>`;
      }).join('');
      inner = b.side == null ? rows
        : `<div class="row" style="grid-template-columns:${pt(lw)} minmax(0,1fr)"><div class="cell label tint"${tl}>${ed(`${p}.side`, b.side, '', 'Title')}</div><div class="cell kids">${rows}</div></div>`;
    }
    return `<div class="block"${o.lh ? ` style="--lh:${o.lh};line-height:${o.lh}"` : ''}${edit ? ` data-b="${i}"` : ''}>${inner}</div>`;
  };

  const h = data.header ?? {};
  let html = `<header class="hd"><div class="hdt">${ed('header.l1', h.l1, 'l1', 'Your name | Roll number')}${ed('header.l2', h.l2, 'l2', 'Institute | Department')}</div><img src="${escapeHtml(logo)}" alt="IIT Madras logo"></header>`;
  const blocks = arr(data.blocks).map(block).join('');
  html += blocks ? `<div class="frame">${blocks}</div>` : '';
  if (ctx.fns.length || data.notes != null) {
    const fns = ctx.fns.slice(); // expansions cannot themselves add footnotes
    html += `<footer class="fn">${fns.map((id, i) => `<span class="f"><sup>${i + 1}</sup>${ed(`fn.${id}`, data.fn?.[id] ?? '', 'inl', 'Full form')}</span>`).join(' ')}${data.notes != null ? ed('notes', data.notes, 'inl', 'Notes, for example * Ongoing') : ''}</footer>`;
  }
  const css = [
    `--font:${FONTS[st.font].css}`, `--size:${st.size}`, `--bar:${st.bar}`, `--barink:${inkOn(st.bar)}`, `--tint:${st.tint}`,
    `--line:${st.lines ? st.line : 0}`, `--lh:${st.lh}`, `--pad:${st.pad}`, `--margin:${st.margin}`, `--barsize:${st.barSize}`, `--baralign:${st.barAlign}`, `--namesize:${st.nameSize}`, `--instsize:${st.instSize}`, `--logosize:${st.logoSize}`, `--topgap:${st.topGap ?? st.margin}`, `--headgap:${st.headGap}`,
  ].join(';');
  return { html: `<div class="content bl-${st.bullet}">${html}</div>`, css };
}

export const DEPARTMENTS = [
  'Aerospace Engineering', 'Applied Mechanics and Biomedical Engineering', 'Biotechnology', 'Chemical Engineering', 'Chemistry',
  'Civil Engineering', 'Computer Science and Engineering', 'Data Science and Artificial Intelligence', 'Electrical Engineering',
  'Engineering Design', 'Humanities and Social Sciences', 'Management Studies', 'Mathematics', 'Mechanical Engineering',
  'Medical Science and Technology', 'Metallurgical and Materials Engineering', 'Ocean Engineering', 'Physics',
];

/** Header text built from the details form. */
export function headerFrom(d) {
  const e = escapeHtml, link = (u, t) => (safeUrl(u) ? `<a href="${e(safeUrl(u))}">${t}</a>` : '');
  return {
    l1: [e(d.name), e(d.roll), e(d.pr), link(d.github, 'GitHub'), link(d.linkedin, 'LinkedIn')].filter(Boolean).join(' | '),
    l2: ['Indian Institute of Technology Madras', d.dept && `Department of ${e(d.dept)}`].filter(Boolean).join(' | '),
  };
}

export const blankResume = () => ({
  v: 1, details: null, style: { ...DEFAULT_STYLE },
  header: { l1: '', l2: 'Indian Institute of Technology Madras' }, blocks: [], fn: {}, notes: null,
});

export const educationBlocks = (dept) => [
  { type: 'bar', t: 'EDUCATION AND SCHOLASTIC ACHIEVEMENTS' },
  {
    type: 'table', head: true, cols: [27, 43, 14, 16],
    rows: [['Program', 'Institution', 'CGPA/%', 'Year'], [dept ? `B.Tech. (${escapeHtml(dept)})` : '', 'Indian Institute of Technology Madras', '', ''], ['', '', '', ''], ['', '', '', '']],
    ph: [[], ['Program', 'Institution', '0.00/10', 'Year'], ['Class XII (Board)', 'School or college, city', '00.0%', 'Year'], ['Class X (Board)', 'School, city', '00.0%', 'Year']],
  },
];

// Where a comment can point. Anything else in an imported file is ignored.
export const FIELD = /^(header\.l[12]|notes|fn\.[a-z\d]{1,12}|blocks\.\d{1,3}\.(t|label|side|rows\.\d+\.\d+|(kids\.\d+\.)?lines\.\d+\.[hr]|kids\.\d+\.label))$/;
const okId = (v) => (/^\w{1,24}$/.test(v) ? v : null);
/** Comments and suggested changes from a reviewer. */
export const cleanNotes = (v) => arr(v).slice(0, 200).filter((n) => FIELD.test(n?.p) && okId(n.id)).map((n) => ({
  id: n.id, p: n.p, by: String(n.by ?? '').slice(0, 60), q: clean(String(n.q ?? '').slice(0, 8000)), text: String(n.text ?? '').slice(0, 2000), ...(typeof n.s === 'string' && { s: clean(n.s.slice(0, 8000)) }),
})).filter((n) => n.text || n.s != null);

/** Rebuild a resume from untrusted data, such as an imported file, keeping only what the editor understands. */
export function normalize(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.blocks)) throw new Error('Not a resume');
  const text = (v) => (typeof v === 'string' ? clean(v.slice(0, 8000)) : ''), short = (v) => (typeof v === 'string' ? v.slice(0, 300) : '');
  const cap = (v, n) => arr(v).slice(0, n);
  const linesOf = (v) => { const l = cap(v, 80).map((x) => ({ t: ['b', 's', 'p'].includes(x?.t) ? x.t : 'b', h: text(x?.h), ...(x?.r != null && { r: text(x.r) }) })); return l.length ? l : [{ t: 'b', h: '' }]; };
  const entry = (b) => ({ type: 'entry', label: b?.label == null ? null : text(b.label), lines: linesOf(b?.lines) });
  const block = (b) => { const x = shape(b); return x && { ...x, ...own(b) }; };
  const shape = (b) => {
    if (b?.type === 'bar') return { type: 'bar', t: text(b.t) };
    if (b?.type === 'entry') return entry(b);
    if (b?.type === 'group') { const kids = cap(b.kids, 30).map(entry); return kids.length ? { type: 'group', label: text(b.label), vert: b.vert !== false, kids } : null; }
    if (b?.type !== 'table') return null;
    const cols = cap(b.cols, 8).map((c) => num(c, 1, 1000, 10)), n = cols.length;
    const rows = cap(b.rows, 80).map((r) => cols.map((_, i) => text(arr(r)[i])));
    if (!n || !rows.length) return null;
    const pick = (v) => [...new Set(arr(v))].filter((i) => Number.isInteger(i) && i >= 0 && i < n);
    return { type: 'table', cols, rows, head: !!b.head, fill: !!b.fill, side: b.side == null ? null : text(b.side), tint: pick(b.tint), left: pick(b.left), ...(Array.isArray(b.ph) && { ph: rows.map((_, i) => cap(b.ph[i], n).map(short)) }) };
  };
  const p = d.details;
  return {
    v: 1, style: cleanStyle(d.style ?? {}), blocks: cap(d.blocks, 200).map(block).filter(Boolean),
    details: p && typeof p === 'object' ? Object.fromEntries(['name', 'roll', 'pr', 'dept', 'github', 'linkedin'].map((k) => [k, short(p[k])])) : null,
    header: { l1: text(d.header?.l1), l2: text(d.header?.l2) }, notes: d.notes == null ? null : text(d.notes),
    ...(cleanNotes(d.review).length && { review: cleanNotes(d.review) }),
    fn: Object.fromEntries(Object.entries(d.fn ?? {}).filter(([k]) => /^[a-z\d]{1,12}$/.test(k)).slice(0, 300).map(([k, v]) => [k, text(v)])),
  };
}
