import test from 'node:test';
import assert from 'node:assert/strict';

// Uses a stand-in for the counting service, so tests never add to the real number.
let n = 40, calls = [], answer = () => ({ ok: true, json: async () => ({ value: n }) }); const saved = new Map();
globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
globalThis.fetch = async (url, o) => { calls.push([url, o]); if (url.includes('/hit/')) n++; return answer(); };
const visit = async (origin) => { globalThis.location = { origin }; calls = []; return (await import(`../src/count.js?${Math.random()}`)).visitors(); };

test('counts a browser once, and sends nothing about it', async () => {
  assert.equal(await visit('https://delalpha1.github.io'), 41);
  assert.equal(calls[0][0], 'https://abacus.jasoncameron.dev/hit/resumecooker-site/visitors');
  assert.deepEqual(calls[0][1], { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  assert.equal(await visit('https://delalpha1.github.io'), 41); assert.match(calls[0][0], /\/get\//);
});
test('offline copies are never counted, and a broken service is ignored', async () => {
  assert.equal(await visit('null'), null); assert.equal(calls.length, 0);
  saved.clear(); answer = () => ({ ok: false }); assert.equal(await visit('https://delalpha1.github.io'), null); assert.equal(saved.size, 0);
  answer = () => { throw new Error('down'); }; assert.equal(await visit('https://delalpha1.github.io'), null);
});
