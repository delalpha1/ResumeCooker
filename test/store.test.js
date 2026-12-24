import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { blankResume, normalize } from '../src/shared/render.js';

const m = new Map(); let full = false;
globalThis.localStorage = { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error('quota'); m.set(k, v); }, removeItem: (k) => m.delete(k) };
const store = await import('../src/store.js');
beforeEach(() => { m.clear(); full = false; });

test('save, reopen, duplicate and delete', () => {
  const r = store.create('One'); r.data.blocks.push({ type: 'bar', t: 'SKILLS' });
  assert.equal(store.save(r.id, { title: 'Two', data: r.data, rev: 1 }).rev, 2);
  assert.equal(store.get(r.id).data.blocks[0].t, 'SKILLS');
  assert.equal(store.copy(r.id).title, 'Two (copy)');
  store.remove(r.id); assert.deepEqual(store.list().map((x) => x.title), ['Two (copy)']);
});
test('two tabs cannot overwrite each other', () => {
  const r = store.create('One'); store.save(r.id, { title: 'A', data: r.data, rev: 1 });
  assert.throws(() => store.save(r.id, { title: 'B', data: r.data, rev: 1 }), /another tab/);
  store.remove(r.id); assert.throws(() => store.save(r.id, { title: 'B', data: r.data, rev: 2 }), /deleted/);
});
test('says so when the browser is full, and skips damaged entries', () => {
  const r = store.create('One'); full = true;
  assert.throws(() => store.save(r.id, { title: 'A', data: r.data, rev: 1 }), /would not save/);
  full = false; m.set('resumecooker:1:bad', '{oops'); m.set('someone-else', '1');
  assert.equal(store.list().length, 1);
});
test('export then import gives the same resume', () => {
  const data = { ...blankResume(), blocks: [{ type: 'entry', label: '<b>A</b>', lines: [{ t: 'b', h: '₹5 <i>x</i>', r: '2024' }] }] };
  const a = store.create('Mine', data), text = store.toFile([store.get(a.id)]); m.clear();
  const [b] = store.fromFile(text);
  assert.equal(b.title, 'Mine'); assert.deepEqual(b.data, normalize(data));
});
test('rejects other files, and cleans hostile ones', () => {
  for (const t of ['', '[]', '{}', 'hello', '{"app":"ResumeCooker","resumes":[]}', '{"app":"ResumeCooker","resumes":[{"title":"x"}]}']) assert.throws(() => store.fromFile(t), /not a ResumeCooker file/);
  assert.equal(m.size, 0);
  const [r] = store.fromFile(JSON.stringify({ app: 'ResumeCooker', resumes: [{ title: 5, data: { details: { name: { a: 1 } }, header: 7, fn: { __proto__x: 'a', ok: '<script>1</script>b' }, style: { font: '</style>' }, blocks: [null, 4, { type: 'bar', t: '<img src=x onerror=1>Hi' }, { type: 'table', cols: 'x' }, { type: 'table', cols: [1, 2], rows: [['a'], null], tint: [0, 9, 'x'] }, { type: 'entry' }, { type: 'group', kids: [] }] } }] }));
  assert.deepEqual(r.data.blocks.map((b) => b.type), ['bar', 'table', 'entry']);
  assert.equal(r.data.blocks[0].t, 'Hi'); assert.deepEqual(r.data.blocks[1].rows, [['a', ''], ['', '']]); assert.deepEqual(r.data.blocks[1].tint, [0]);
  assert.deepEqual(r.data.fn, { ok: 'b' });
});
