// The features added after the first round of student feedback, used in a real browser with no network.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { hasBrowser, start } from './browser.js';

const page = new URL('../dist/index.html', import.meta.url).href, skip = !hasBrowser && 'no browser found';
let b;
const J = `const wait = (n) => new Promise((r) => setTimeout(r, n)), $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const pal = (t) => $$('.pal button').find((x) => x.textContent.trim().startsWith(t)).click();
  const press = (t) => $$('button').find((x) => x.textContent.trim() === t).click();
  const pick = (t, a, z) => { const r = document.createRange(); r.setStart(t, a); r.setEnd(t, z); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };\n`;
const run = (code) => b.run(J + code);
const mouse = (type, x, y, buttons = 1) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
const drag = async (x, y, to) => { await mouse('mousePressed', x, y); for (const k of [0.3, 0.7, 1]) await mouse('mouseMoved', x + (to - x) * k, y); await mouse('mouseReleased', to, y, 0); };

before(async () => {
  if (skip) return;
  b = await start();
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 1000, deviceScaleFactor: 1, mobile: false });
  await b.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await b.open(page);
  await run(`$('#new').click(); await wait(300); const f = $('dialog form').elements;
    f.name.value = 'Asha Example'; f.roll.value = 'AB24B001'; f.dept.value = 'Physics'; $('dialog form').requestSubmit();
    pal('Role with points'); pal('Several roles'); pal('Course grid with title'); pal('Skills row');`);
});
after(() => b?.stop());

const left = (box) => run(`return $$('.zoom [data-b="${box}"] .cell.lines')[0].getBoundingClientRect().left`);
const grip = (box, n = 0) => run(`$('.zoom [data-b="${box}"] .lines .ed').focus(); await wait(50); const r = $$('.colgrip')[${n}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]`);

test('dividers of different boxes line up', { skip }, async () => {
  const at = [await left(2), await left(3), ...await run(`return [4, 5].map((i) => $('.zoom [data-b="' + i + '"] .cell + .cell').getBoundingClientRect().left)`)];
  assert.ok(Math.max(...at) - Math.min(...at) < 0.15, at.join(' '));
});

test('dragging a divider resizes one box, snaps to others, and can apply to all', { skip }, async () => {
  const a = await left(2), other = await left(3), [x, y] = await grip(2);
  await drag(x, y, x + 50);
  assert.ok(Math.abs(await left(2) - a - 50) < 2, `${await left(2)} ${a}`);
  assert.ok(Math.abs(await left(3) - other) < 0.1);
  const [x2, y2] = await grip(2); await drag(x2, y2, x + 4);
  assert.ok(Math.abs(await left(2) - other) < 0.3, 'snaps back in line');
  const [gx, gy] = await grip(3); await drag(gx, gy, gx + 25);
  assert.ok(await run(`return $('.zoom [data-b="3"] .vert').getBoundingClientRect().width`) > 40);
  assert.ok(Math.abs(await left(3) - other) < 0.3, 'points stay in line');
  const [x3, y3] = await grip(2); await drag(x3, y3, x3 + 60);
  await run(`press('Use this width in all boxes')`);
  assert.ok(Math.abs(await left(2) - await left(3)) < 0.15);
  assert.ok(await left(3) > other + 40);
});

test('line spacing can differ for one box and its title', { skip }, async () => {
  const r = await run(`const h = (s) => $(s).getBoundingClientRect().height, L = '.zoom [data-b="2"] .lines .ed', O = '.zoom [data-b="3"] .lines .ed', T = '.zoom [data-b="2"] .label .ed';
    const a = h(L), o = h(O); $(L).focus(); await wait(50);
    const set = (k, v) => { const i = $('#box [data-k=' + k + ']'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
    set('lh', 1.8); const t = h(T); set('tlh', 0.9);
    return [h(L) / a, h(O) / o, h(T) / t]`);
  assert.ok(Math.abs(r[0] - 1.5) < 0.02 && Math.abs(r[1] - 1) < 0.01 && Math.abs(r[2] - 0.5) < 0.02, r.join(' '));
});

test('shows the size and colour in use, and remembers recent colours', { skip }, async () => {
  const r = await run(`const el = () => $('.zoom [data-p="blocks.2.lines.0.h"]'), fs = $('#fs'), now = () => fs.selectedOptions[0].textContent, seen = [];
    el().focus(); document.execCommand('insertText', false, 'Hello big world'); await wait(60); seen.push(now());
    pick(el().firstChild, 0, 5); await wait(60); fs.value = '14'; fs.dispatchEvent(new Event('change')); await wait(60); seen.push(now(), el().querySelector('[data-fs]').textContent);
    getSelection().selectAllChildren(el()); await wait(60); seen.push(now());
    pick(el().lastChild, 1, 4); await wait(60); $('#color').click(); $('#colors [data-c="#C00000"]').click(); await wait(60);
    seen.push($('#color').title, el().querySelector('[data-c]').textContent); $('#color').click(); seen.push($('#colors .now').textContent, $$('#colors .sw')[1].children.length); $('#color').click();
    $('[data-font=inter]').click(); seen.push($('.fonts summary').textContent); return seen`);
  assert.deepEqual(r, ['Size 10 pt', 'Size 14 pt', 'Hello', 'Mixed sizes', 'Text colour: #C00000', 'big', 'Now: #C00000', 1, 'Font: Inter']);
});

test('a reviewer can comment and suggest an edit, and the owner can accept it', { skip }, async () => {
  const link = await run(`$('#share').click(); await wait(200); const l = $('dialog [name=link]').value; press('Close'); $('#back').click(); await wait(100); return l`);
  assert.match(link, /^https:\/\/delalpha1\.github\.io\/ResumeCooker\/#\/v\//);
  assert.ok(link.length < 4000, `${link.length}`);
  const reply = await run(`location.hash = ${JSON.stringify(link.slice(link.indexOf('#')))}; await wait(300);
    const f = $('.rv [data-p="blocks.2.lines.0.h"]'); f.focus(); getSelection().selectAllChildren(f); document.execCommand('insertText', false, 'A better line'); await wait(30);
    $('.rv [data-p="blocks.2.lines.1.h"]').focus(); await wait(30); const t = $('#text'); t.value = 'Add a number <img src=x>'; t.dispatchEvent(new Event('input'));
    $('#send').click(); const n = $('dialog [name=by]'); n.value = 'Ravi'; n.dispatchEvent(new Event('input')); await wait(200); const l = $('dialog [name=link]').value; press('Close'); return l`);
  const r = await run(`location.hash = ${JSON.stringify(reply.slice(reply.indexOf('#')))}; await wait(400);
    const seen = [$('#review h3').textContent, $$('#review .cm > b').map((x) => x.textContent).join(), $$('.zoom .noted').length, $$('#review img').length];
    press('Accept'); await wait(50); seen.push($('.zoom [data-p="blocks.2.lines.0.h"]').innerText, $('#review h3').textContent); press('Done'); await wait(50); seen.push($('#review').hidden); return seen`);
  assert.deepEqual(r, ['Feedback (2)', 'Ravi,Ravi', 2, 0, 'A better line', 'Feedback (1)', true]);
  assert.equal(await run(`location.hash = '#/c/notalink'; await wait(200); return $('h1').textContent`), 'This link did not open');
});

test('the Word file is well formed and holds the text', { skip }, async () => {
  const r = await run(`location.hash = ''; await wait(200); $('[data-a=open]').click(); await wait(300);
    let blob, name; const make = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (x) => { blob = x; return make(x); }; HTMLAnchorElement.prototype.click = function () { name = this.download; };
    $('#word').click(); $('dialog form').requestSubmit(); HTMLAnchorElement.prototype.click = click; URL.createObjectURL = make;
    const u = new Uint8Array(await blob.arrayBuffer()), v = new DataView(u.buffer), files = {}, str = (d) => new TextDecoder().decode(d); let i = 0;
    while (v.getUint32(i, true) === 0x04034b50) { const s = v.getUint32(i + 18, true), n = v.getUint16(i + 26, true); files[str(u.subarray(i + 30, i + 30 + n))] = u.subarray(i + 30 + n, i + 30 + n + s); i += 30 + n + s; }
    const bad = Object.entries(files).filter(([k, d]) => !k.endsWith('png') && new DOMParser().parseFromString(str(d), 'text/xml').querySelector('parsererror')).map((x) => x[0]);
    return [name, bad, str(files['word/document.xml']).includes('A better line'), Object.keys(files).length]`);
  assert.deepEqual(r, ['AB24B001_My_resume.docx', [], true, 8]);
});

test('the name, institute line and logo can be resized, and go back to the default', { skip }, async () => {
  const r = await run(`const at = () => [getComputedStyle($('.zoom .l1')).fontSize, getComputedStyle($('.zoom .l2')).fontSize, getComputedStyle($('.zoom .hd img')).width].map((x) => parseFloat(x) / 4), seen = [at()];
    $('.zoom .l1').focus(); await wait(50);
    for (const [k, v] of [['nameSize', 18], ['instSize', 10], ['logoSize', 44]]) { const i = $('#box [data-s=' + k + ']'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
    seen.push(at()); $('#back').click(); await wait(100); $('[data-a=open]').click(); await wait(200); seen.push(at()); $('.zoom .l2').focus(); await wait(50); press('Use default sizes and spacing'); seen.push(at()); return seen`);
  assert.deepEqual(r, [[13, 12, 31], [18, 10, 44], [18, 10, 44], [13, 12, 31]]);
});

test('the space above and below the name can be changed, and counts towards the page', { skip }, async () => {
  const r = await run(`const k = () => 595.28 / $('.zoom').getBoundingClientRect().width, y = (s, e) => $(s).getBoundingClientRect()[e];
    const at = () => [(y('.zoom .hd', 'top') - y('.zoom', 'top')) * k(), (y('.zoom .frame', 'top') - Math.max(y('.zoom .hd img', 'bottom'), y('.zoom .hdt', 'bottom'))) * k()].map((x) => Math.round(x * 2) / 2), seen = [at()];
    const set = (q, v) => { const i = $(q); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
    set('#style [data-s=margin]', 16); seen.push(at()); $('.zoom .l1').focus(); await wait(50);
    set('#box [data-s=topGap]', 3); set('#box [data-s=headGap]', 10); seen.push(at()); set('#style [data-s=margin]', 12); seen.push(at());
    set('#box [data-s=topGap]', 0); seen.push(at()); press('Use default sizes and spacing'); seen.push(at()); return seen`);
  assert.deepEqual(r, [[12, 4], [16, 4], [3, 10], [3, 10], [0, 10], [12, 4]]);
});

test('no errors, and nothing asked of the network', { skip }, () => { assert.deepEqual(b.errors, []); assert.deepEqual(b.requests, []); });
