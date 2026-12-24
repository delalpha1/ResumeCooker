import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, renderSheet, blankResume, educationBlocks, headerFrom, safeUrl } from '../public/shared/render.js';

test('keeps formatting students use', () => {
  const h = '<b>Won</b> <i>1<sup>st</sup></i> of <u>500</u><br>H<sub>2</sub>O &amp; ₹5';
  assert.equal(clean(h), h);
  assert.equal(clean('<strong>a</strong><em>b</em>'), '<b>a</b><i>b</i>');
  assert.match(clean('<span data-fs="8">x</span>'), /data-fs="8" style="font-size:calc\(var\(--pt\)\*8\)">x<\/span>/);
});
test('is stable when cleaned twice', () => {
  for (const h of ['<b>a<i>b</b>c</i>', 'a < b & c > d', '<a href="github.com/x?a=1&b=2">g</a>', '<span style="font-weight: normal">n</span>', '<sup data-fn="n1">4</sup>']) assert.equal(clean(clean(h)), clean(h));
});
test('removes anything that could run or leak', () => {
  for (const h of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<a href="javascript:alert(1)">x</a>', '<b onclick="x()">y</b>', '<svg><script>1</script></svg>', '<span data-fs="8;x" style="background:url(//evil)">z</span>', '<iframe src=//e>', '<scr<script>ipt>alert(1)</script>', '<a href="java&#115;cript:alert(1)">x</a>', '<a title=">" onclick="x">y</a>']) {
    const o = clean(h);
    assert.doesNotMatch(o, /<(script|img|svg|iframe)|onerror=|onclick=|javascript:|evil/i, h + ' -> ' + o);
  }
  assert.equal(safeUrl('data:text/html,x'), '');
  assert.equal(safeUrl('github.com/a'), 'https://github.com/a');
});
test('bad style values cannot break out', () => {
  const d = { ...blankResume(), style: { bar: 'red;} body{', size: '9;x', font: 'constructor', line: 'a' }, blocks: [null, { type: 'x' }, { type: 'table', rows: 'no', cols: ['1;x'] }, { type: 'entry', label: 5, lines: [null] }] };
  const { css, html } = renderSheet(d, { edit: true });
  assert.doesNotMatch(css, /red|body|;x/); assert.ok(html);
});
test('footnotes are numbered in page order', () => {
  const d = blankResume();
  d.blocks = [{ type: 'entry', label: null, lines: [{ t: 'b', h: 'B<sup data-fn="b">9</sup> A<sup data-fn="a">9</sup> B<sup data-fn="b">9</sup>' }] }];
  d.fn = { a: 'Alpha', b: 'Beta' };
  const { html } = renderSheet(d);
  assert.deepEqual([...html.matchAll(/data-fn="(\w)" contenteditable="false">(\d)</g)].map((m) => m[1] + m[2]), ['b1', 'a2', 'b1']);
  assert.ok(html.indexOf('Beta') < html.indexOf('Alpha'));
});
test('details fill the header and education row', () => {
  const h = headerFrom({ name: 'A <b>', roll: 'AB24B001', pr: '', dept: 'Civil Engineering', github: 'github.com/a' });
  assert.equal(h.l1, 'A &lt;b&gt; | AB24B001 | <a href="https://github.com/a">GitHub</a>');
  assert.equal(h.l2, 'Indian Institute of Technology Madras | Department of Civil Engineering');
  assert.equal(educationBlocks('Civil Engineering')[1].rows[1][0], 'B.Tech. (Civil Engineering)');
});
