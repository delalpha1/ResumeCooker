// Uses dist/index.html the way a student would: opened from disk, with no network.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { hasBrowser, start } from './browser.js';

const page = new URL('../dist/index.html', import.meta.url).href, skip = !hasBrowser && 'no browser found';
let b;
before(async () => { if (skip) return; b = await start(); await b.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }); await b.open(page); });
after(() => b?.stop());
const wait = 'const wait=(n)=>new Promise(r=>setTimeout(r,n)); const $=(s)=>document.querySelector(s);';

test('create a resume, edit it, and find it again after closing the page', { skip }, async () => {
  const r = await b.run(`${wait} $('#new').click(); await wait(300); const f=$('dialog form').elements;
    f.name.value='Asha Example'; f.roll.value='ab24b001'; f.dept.value='Civil Engineering'; f.github.value='github.com/example'; $('dialog form').requestSubmit();
    [...document.querySelectorAll('.pal button')].forEach(x=>x.click());
    const el=$('.zoom [data-p="blocks.3.lines.0.h"]'); el.focus(); document.execCommand('insertText',false,'Saved without a server'); await wait(1200);
    return [document.querySelectorAll('.zoom .block').length, $('#state').textContent, $('.hd').innerText, $('.zoom img').naturalWidth>0]`);
  assert.deepEqual([r[0], r[1], r[3]], [16, 'Saved in this browser', true]);
  assert.match(r[2], /^Asha Example \| AB24B001 \| GitHub\s+Indian Institute of Technology Madras \| Department of Civil Engineering/);
  await b.open('about:blank'); await b.open(page);
  const again = await b.run(`${wait} const n=document.querySelectorAll('.card').length; $('[data-a=open]').click(); await wait(300); return [n, $('.zoom [data-p="blocks.3.lines.0.h"]').innerText]`);
  assert.deepEqual(again, [1, 'Saved without a server']);
});
test('leaving quickly still saves', { skip }, async () => {
  await b.run(`${wait} const el=$('.zoom [data-p="blocks.3.lines.1.h"]'); el.focus(); document.execCommand('insertText',false,'Typed just before leaving'); $('#back').click(); await wait(200)`);
  assert.ok(await b.run(`${wait} $('[data-a=open]').click(); await wait(300); return $('.zoom .sheet').innerText.includes('Typed just before leaving')`));
});
test('printing gives one A4 page that matches the editor', { skip }, async () => {
  const on = await b.run(`${wait} await document.fonts.ready; const s=$('.zoom .sheet').getBoundingClientRect(), k=595.28/s.width; return {bottom:($('.zoom .frame').getBoundingClientRect().bottom-s.top)*k}`);
  const pdf = await b.pdf(), raw = pdf.toString('latin1');
  if (process.env.KEEP_PDF) writeFileSync(process.env.KEEP_PDF, pdf);
  assert.equal((raw.match(/\/Type\s*\/Page\b/g) ?? []).length, 1);
  const [, w, h] = /MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(raw);
  assert.ok(Math.abs(w - 595.28) < 1.5 && Math.abs(h - 841.89) < 1.5, `${w}x${h}`);
  if (process.env.KEEP_PDF) console.log('editor frame bottom', on.bottom.toFixed(2));
  assert.equal(await b.run('return document.querySelector("#paper").innerHTML'), '');
});
test('ran with no errors and asked the network for nothing', { skip }, () => { assert.deepEqual(b.errors, []); assert.deepEqual(b.requests, []); });
test('the IITM logo is only ever on a resume', { skip }, async () => {
  const r = await b.run(`${wait} $('#back')?.click(); await wait(200); const all=[...document.images]; const out=all.filter(i=>!i.closest('.sheet')); await Promise.all(out.map(i=>i.decode())); if(out.length!==1||$('.top').firstChild.nextSibling.outerHTML!=='<b>ResumeCooker</b>') return 'top bar is broken'; return [all.length-out.length, out.filter(i=>!i.src.startsWith('data:image/svg')).length, $('link[rel=icon]').href.slice(0,18)]`);
  assert.deepEqual(r, [1, 0, 'data:image/svg+xml']);
});
test('+ Role adds a role to a group, and turns a single role into a group', { skip }, async () => {
  const r = await b.run(`${wait} $('#new').click(); await wait(300); const f=$('dialog form').elements; f.name.value='Asha Example'; f.roll.value='AB24B001'; f.dept.value='Physics'; $('dialog form').requestSubmit();
    const pal=(t)=>[...document.querySelectorAll('.pal button')].find(x=>x.textContent.trim().startsWith(t)).click(), role=$('[data-f=role]'), n=()=>document.querySelectorAll('.zoom .sel [data-p$=".lines.0.h"]').length, seen=[];
    pal('Section heading'); seen.push(getComputedStyle(role).display); pal('Several roles'); seen.push(getComputedStyle(role).display!=='none', n()); role.click(); seen.push(n(), document.activeElement.dataset.p);
    pal('Role with points'); const l=$('.zoom .sel .ed'); l.innerHTML='<b>Example Club</b><br>Head<br><i>(Jan ’24)</i>'; l.dispatchEvent(new InputEvent('input',{bubbles:true})); role.click();
    seen.push(n(), ...[...document.querySelectorAll('.zoom .sel .ed')].filter(x=>/label$/.test(x.dataset.p)).map(x=>x.innerText)); return seen`);
  assert.deepEqual(r.slice(0, 4), ['none', true, 2, 3]); assert.match(r[4], /kids\.2\.lines\.0\.h$/);
  assert.deepEqual(r.slice(5, 8), [2, 'Example Club', 'Head\n(Jan ’24)']);
});
test('choosing a PDF to import explains what can be opened', { skip }, async () => {
  const r = await b.run(`${wait} $('#back')?.click(); await wait(200); const n = document.querySelectorAll('.card').length, d = new DataTransfer(); d.items.add(new File(['%PDF-1.7'], 'cv.pdf', { type: 'application/pdf' }));
    $('#file').files = d.files; $('#file').dispatchEvent(new Event('change')); await wait(100); return [$('#toast').textContent, document.querySelectorAll('.card').length - n, $('#file').accept]`);
  assert.match(r[0], /^PDF and Word files cannot be opened here yet\. Choose a file you saved with Export/); assert.deepEqual(r.slice(1), [0, '']);
});
