// Resumes live in this browser's own storage. Nothing is ever sent anywhere.
import { blankResume, normalize } from './shared/render.js';

const PRE = 'resumecooker:1:', MAX_FILE = 5_000_000;
const oops = (msg, code) => Object.assign(new Error(msg), { code });
const title = (t) => String(t ?? '').trim().slice(0, 80) || 'Untitled resume';
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(36).padStart(2, '0')).join('');

function write(r) {
  try { localStorage.setItem(PRE + r.id, JSON.stringify(r)); } catch {
    throw oops('This browser would not save your work. Its storage may be full, or it may be in private mode. Export your resume now so you do not lose it.', 'storage');
  }
  return r;
}
export function works() {
  try { localStorage.setItem(`${PRE}test`, '1'); localStorage.removeItem(`${PRE}test`); return true; } catch { return false; }
}
export function get(id) {
  let r; try { r = JSON.parse(localStorage.getItem(PRE + id)); return r && { ...r, data: normalize(r.data) }; } catch { return null; }
}
export function list() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PRE)) { const r = get(k.slice(PRE.length)); if (r) out.push(r); } }
  return out.sort((a, b) => b.updated - a.updated);
}
export const create = (name, data = blankResume()) => write({ id: newId(), title: title(name), data, rev: 1, updated: Date.now() });
export function copy(id) { const r = get(id); if (!r) throw oops('Resume not found'); return create(`${r.title.slice(0, 73)} (copy)`, r.data); }
export const remove = (id) => localStorage.removeItem(PRE + id);
export function save(id, { title: t, data, rev }) {
  const cur = get(id);
  if (!cur) throw oops('This resume was deleted in another tab. Export it to keep this version.', 'conflict');
  if (cur.rev !== rev) throw oops('This resume was changed in another tab. Reload to get the latest version.', 'conflict');
  return write({ id, title: title(t), data, rev: rev + 1, updated: Date.now() });
}

export const toFile = (rs) => JSON.stringify({ app: 'ResumeCooker', version: 1, resumes: rs.map(({ title: t, data }) => ({ title: t, data })) }, null, 1);
export function fromFile(text) {
  const bad = oops('That is not a ResumeCooker file. Choose a file you exported from here.');
  if (text.length > MAX_FILE) throw bad;
  let f; try { f = JSON.parse(text); } catch { throw bad; }
  if (f?.app !== 'ResumeCooker' || !Array.isArray(f.resumes) || !f.resumes.length) throw bad;
  let ready; try { ready = f.resumes.slice(0, 200).map((r) => [title(r.title), normalize(r.data)]); } catch { throw bad; }
  return ready.map(([t, d]) => create(t, d));
}
/** Adds a reviewer's notes to the resume they belong to. */
export function addNotes(id, merge) { const r = get(id); if (!r) return null; return save(id, { ...r, data: { ...r.data, review: merge(r.data.review) } }); }
