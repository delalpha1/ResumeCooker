// Writes a resume as a Word file (.docx), which Google Docs can open too.
// The whole resume is one table, so column lines stay where they are on the page.
import { FONTS, PAGE, arr, clean, cleanStyle, inkOn, own, widths } from './shared/render.js';

const x = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(nbsp|lt|gt|quot|amp|apos));/gi, (_, d, h, n) => (n ? { nbsp: '\u00a0', lt: '<', gt: '>', quot: '"', amp: '&', apos: "'" }[n.toLowerCase()] : String.fromCodePoint(Math.min(0x10ffff, d ? +d : parseInt(h, 16)))));
const tw = (pt) => Math.round(pt * 20);

/* ---- a plain zip file, without compression ---- */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (b) => { let c = -1; for (const v of b) c = TABLE[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
export function zip(files) {
  const out = [], dir = []; let at = 0;
  for (const [name, body] of files) {
    const n = new TextEncoder().encode(name), b = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    const head = new DataView(new ArrayBuffer(26)); [[0, 20], [8, 0x5a21]].forEach(([o, v]) => head.setUint16(o, v, true));
    head.setUint32(10, crc(b), true); head.setUint32(14, b.length, true); head.setUint32(18, b.length, true); head.setUint16(22, n.length, true);
    const h = new Uint8Array(head.buffer), end = new DataView(new ArrayBuffer(14)); end.setUint32(10, at, true);
    out.push(Uint8Array.of(80, 75, 3, 4), h, n, b); dir.push(Uint8Array.of(80, 75, 1, 2, 20, 0), h, new Uint8Array(end.buffer).subarray(0, 14), n);
    at += 30 + n.length + b.length;
  }
  const size = dir.reduce((s, d) => s + d.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...out, ...dir, e.buffer], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/** @param {Uint8Array} logo the PNG shown at the top right */
export function toDocx(data, logo) {
  const st = cleanStyle(data.style), ctx = { fns: [] }, links = [], font = x(FONTS[st.font].word ?? FONTS[st.font].name);
  const { W, line } = widths(st), ink = inkOn(st.bar).slice(1), bar = st.bar.slice(1), tint = st.tint.slice(1);

  // One run of text per change of format. `base` is the format the box gives its text.
  function runs(html, base = {}) {
    const stack = [{ size: st.size, ...base }]; let out = '', max = stack[0].size, link = 0;
    const push = (f, t) => {
      const props = `<w:rPr>${f.b ? '<w:b/>' : ''}${f.i ? '<w:i/>' : ''}${f.color ? `<w:color w:val="${f.color}"/>` : ''}<w:sz w:val="${Math.round(f.size * 2)}"/><w:szCs w:val="${Math.round(f.size * 2)}"/>${f.u ? '<w:u w:val="single"/>' : ''}${f.v ? `<w:vertAlign w:val="${f.v}"/>` : ''}</w:rPr>`;
      out += `<w:r>${props}${t}</w:r>`;
    };
    for (const [tok, close, name, a = ''] of clean(html, ctx).matchAll(/<(\/?)([a-z]+)([^>]*)>|[^<]+/g)) {
      const f = stack.at(-1);
      if (!name) { max = Math.max(max, f.size); push(f, `<w:t xml:space="preserve">${x(text(tok))}</w:t>`); continue; }
      if (name === 'br') { push(f, '<w:br/>'); continue; }
      if (close) { const was = stack.pop(); if (name === 'a' && was.link) { out += '</w:hyperlink>'; link--; } continue; }
      const n = { ...f, link: false };
      if (name === 'b') n.b = true; if (name === 'i') n.i = true; if (name === 'u') n.u = true;
      if (name === 'sup') n.v = 'superscript'; if (name === 'sub') n.v = 'subscript';
      if (name === 'span') {
        const fs = /data-fs="([\d.]+)"/.exec(a), c = /data-c="#(\w{6})"/.exec(a);
        if (fs) n.size = +fs[1]; if (c) n.color = c[1]; if (/\bnb\b/.test(a)) n.b = false; if (/\bni\b/.test(a)) n.i = false;
      }
      if (name === 'a') {
        n.u = true; if (!base.onBar) n.color = '0563C1';
        if (!link) { links.push(text(/href="([^"]*)"/.exec(a)[1])); out += `<w:hyperlink r:id="L${links.length}">`; n.link = true; link++; }
      }
      stack.push(n);
    }
    return { out, max };
  }
  const para = (html, { base, lh = st.lh, align, bullet, right, width, before = 0 } = {}) => {
    const a = runs(html, base), b = right != null ? runs(right, base) : null, size = Math.max(a.max, b?.max ?? 0);
    return `<w:p><w:pPr>${bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}${b ? `<w:tabs><w:tab w:val="right" w:pos="${tw(width)}"/></w:tabs>` : ''}<w:spacing w:before="${tw(before)}" w:after="0" w:line="${tw(size * lh)}" w:lineRule="exact"/>${align ? `<w:jc w:val="${align}"/>` : ''}<w:rPr><w:sz w:val="${Math.round(size * 2)}"/></w:rPr></w:pPr>${a.out}${b ? `<w:r><w:tab/></w:r>${b.out}` : ''}</w:p>`;
  };

  /* ---- boxes to table rows. Cells give their left and right edge in points. ---- */
  const rows = [], cell = (l, r, body, o = {}) => ({ l, r, body, pad: 3, ...o });
  const merge = (c, i) => ({ ...c, vm: i ? 'continue' : 'restart', ...(i && { body: '<w:p><w:pPr><w:spacing w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>' }) });
  const parts = (e, l, lh) => { // shaded lines have lines above and below, so each is its own row
    const out = [], width = W - l - 8; let open = null;
    for (const n of arr(e.lines)) {
      const s = n.t === 's', p = para(n.h, { lh, bullet: n.t === 'b', right: n.r, width, base: { i: s } });
      if (s) { out.push(cell(l, W, p, { fill: tint, pad: 4 })); open = null; } else if (open) open.body += p; else out.push(open = cell(l, W, p, { pad: 4 }));
    }
    return out.length ? out : [cell(l, W, '<w:p/>')];
  };
  const entry = (e, l0, lw, lh, tlh) => {
    if (e.label == null) return parts(e, l0, lh).map((c) => [c]);
    const t = cell(l0, lw, para(e.label, { lh: tlh, align: 'center' }), { fill: tint });
    return parts(e, lw, lh).map((c, i) => [merge(t, i), c]);
  };
  for (const b of data.blocks) {
    const { lw, gw } = widths(st, b), o = own(b), lh = o.lh ?? st.lh, tlh = o.tlh ?? lh;
    if (b.type === 'bar') rows.push([cell(0, W, para(b.t, { lh, align: st.barAlign === 'left' ? 'left' : 'center', base: { b: true, size: st.barSize, color: ink, onBar: true } }), { fill: bar, pad: 4 })]);
    if (b.type === 'entry') rows.push(...entry(b, 0, lw, lh, tlh));
    if (b.type === 'group') {
      const v = b.vert !== false, t = cell(0, gw, para(b.label, { lh: tlh, align: 'center', base: { b: v } }), { fill: tint, turn: v, pad: v ? 0 : 3 });
      b.kids.flatMap((k) => entry(k, gw, lw, lh, lh)).forEach((r, i) => rows.push([merge(t, i), ...r]));
    }
    if (b.type === 'table') {
      const l0 = b.side == null ? 0 : lw, sum = b.cols.reduce((a, c) => a + c, 0), edge = [l0];
      b.cols.forEach((c) => edge.push(edge.at(-1) + (c / sum) * (W - l0)));
      const t = b.side != null && cell(0, lw, para(b.side, { lh: tlh, align: 'center' }), { fill: tint });
      b.rows.forEach((r, ri) => rows.push([...(t ? [merge(t, ri)] : []), ...b.cols.map((_, c) => {
        const head = b.head && ri === 0, strong = head || arr(b.tint).includes(c);
        return cell(edge[c], edge[c + 1], para(r[c], { lh, align: arr(b.left).includes(c) && !head ? 'left' : 'center', base: { b: strong } }), { fill: strong || b.fill ? tint : null });
      })]));
    }
  }

  // Every column edge in the resume becomes a grid line; edges under 1pt apart count as one.
  const grid = [0];
  for (const e of [...new Set(rows.flat().flatMap((c) => [tw(c.l), tw(c.r)]))].sort((a, b) => a - b)) if (e - grid.at(-1) >= 20) grid.push(e);
  if (tw(W) - grid.at(-1) < 20 && grid.length > 1) grid[grid.length - 1] = tw(W);
  const g = (pt) => grid.reduce((best, e, i) => (Math.abs(e - tw(pt)) < Math.abs(grid[best] - tw(pt)) ? i : best), 0);
  const edge = (k) => `<w:${k} w:val="${line ? 'single' : 'nil'}"${line ? ` w:sz="${Math.max(2, Math.round(line * 8))}" w:space="0" w:color="000000"` : ''}/>`;
  const tcXml = (c, pad) => { const a = g(c.l), z = Math.max(a + 1, g(c.r)); return `<w:tc><w:tcPr><w:tcW w:w="${grid[z] - grid[a]}" w:type="dxa"/>${z - a > 1 ? `<w:gridSpan w:val="${z - a}"/>` : ''}${c.vm ? `<w:vMerge w:val="${c.vm}"/>` : ''}${c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>` : ''}<w:tcMar><w:top w:w="${tw(pad)}" w:type="dxa"/><w:left w:w="${tw(c.pad)}" w:type="dxa"/><w:bottom w:w="${tw(pad)}" w:type="dxa"/><w:right w:w="${tw(c.pad)}" w:type="dxa"/></w:tcMar>${c.turn ? '<w:textDirection w:val="btLr"/>' : ''}<w:vAlign w:val="center"/></w:tcPr>${c.body}</w:tc>`; };
  const table = rows.length ? `<w:tbl><w:tblPr><w:tblW w:w="${tw(W)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(edge).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid.slice(1).map((e, i) => `<w:gridCol w:w="${e - grid[i]}"/>`).join('')}</w:tblGrid>${rows.map((r) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c) => tcXml(c, c.fill === bar ? st.pad / 2 : st.pad)).join('')}</w:tr>`).join('')}</w:tbl>` : '';

  const emu = Math.round(st.logoSize * 12700), side = tw(st.logoSize + 9), hw = W - st.logoSize - 9;
  const pic = `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="right"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emu}" cy="${emu}"/><wp:docPr id="1" name="Logo" descr="IIT Madras logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="logo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu}" cy="${emu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  const head = `<w:tbl><w:tblPr><w:tblW w:w="${tw(W)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="40" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${tw(hw)}"/><w:gridCol w:w="${side}"/></w:tblGrid><w:tr>${[[tw(hw), para(data.header?.l1, { base: { b: true, size: st.nameSize, color: bar } }) + para(data.header?.l2, { base: { size: st.instSize } })], [side, pic]].map(([w, b]) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${b}</w:tc>`).join('')}</w:tr></w:tbl>`;
  const gap = (n) => `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${n}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`;
  const small = { base: { size: 6.5 }, lh: 1.2 }, fns = ctx.fns.slice();
  const foot = fns.map((id, i) => `<sup>${i + 1}</sup>${clean(data.fn?.[id] ?? '')}`).concat(data.notes ? [clean(data.notes)] : []).join('  ');
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', m = tw(st.margin);
  const doc = `${X}<w:document ${NS}><w:body>${head}${gap(Math.max(20, Math.round(st.headGap * 15)))}${table}${foot ? para(foot, { ...small, before: 2 }) : gap(60)}<w:sectPr><w:pgSz w:w="${tw(PAGE.w)}" w:h="${tw(PAGE.h)}"/><w:pgMar w:top="${tw(st.topGap ?? st.margin)}" w:right="${m}" w:bottom="${Math.min(m, 120)}" w:left="${tw(st.margin + line)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const hang = tw(st.size * 0.81), dot = { disc: '•', small: '·', ring: '○' }[st.bullet], R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const rel = (id, type, target, ext = '') => `<Relationship Id="${id}" Type="${R}/${type}" Target="${x(target)}"${ext}/>`, ct = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${ct}.document.main+xml"/>${['styles', 'numbering', 'settings'].map((n) => `<Override PartName="/word/${n}.xml" ContentType="${ct}.${n}+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships">${rel('d', 'officeDocument', 'word/document.xml')}</Relationships>`],
    ['word/document.xml', doc],
    ['word/_rels/document.xml.rels', `${X}<Relationships xmlns="${P}/relationships">${rel('s', 'styles', 'styles.xml')}${rel('n', 'numbering', 'numbering.xml')}${rel('t', 'settings', 'settings.xml')}${rel('logo', 'image', 'media/logo.png')}${links.map((u, i) => rel(`L${i + 1}`, 'hyperlink', u, ' TargetMode="External"')).join('')}</Relationships>`],
    ['word/styles.xml', `${X}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="${Math.round(st.size * 2)}"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`],
    ['word/numbering.xml', `${X}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${dot}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${hang}" w:hanging="${hang}"/></w:pPr><w:rPr><w:b w:val="0"/><w:i w:val="0"/><w:color w:val="000000"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`],
    ['word/settings.xml', `${X}<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`],
    ['word/media/logo.png', logo],
  ]);
}
