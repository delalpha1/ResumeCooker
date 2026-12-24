// Feedback without a server: the resume travels inside the link itself, after the #,
// which browsers never send to any website. The reviewer sends a reply link or file back.
import { cleanNotes, normalize, plain } from './shared/render.js';
import { toast } from './ui.js';

const SITE = 'https://delalpha1.github.io/ResumeCooker/', MAX = 5_000_000;
const BAD = 'That link or file is incomplete or is not from ResumeCooker. Ask for it to be sent again, as a file if possible.';

async function pump(bytes, stream) {
  const out = [], r = new Blob([bytes]).stream().pipeThrough(stream).getReader(); let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; if ((n += value.length) > MAX) { r.cancel(); throw new Error(BAD); } out.push(value); }
  return new Uint8Array(await new Blob(out).arrayBuffer());
}
async function pack(o) {
  const b = await pump(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw')); let s = '';
  for (const v of b) s += String.fromCharCode(v);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const here = () => (location.protocol.startsWith('http') ? location.origin + location.pathname : SITE);

/** @returns {Promise<{link:string, file:string}>} */
export async function reviewRequest(id, title, data) {
  const { review, details, ...rest } = data, o = { app: 'ResumeCooker', kind: 'review', id, title, data: { ...rest, details: null } };
  return { link: `${here()}#/v/${await pack(o)}`, file: JSON.stringify(o) };
}
export async function reviewReply(id, title, by, notes) {
  const o = { app: 'ResumeCooker', kind: 'reply', id, title, notes: notes.map((n) => ({ ...n, by })) };
  return { link: `${here()}#/c/${await pack(o)}`, file: JSON.stringify(o) };
}
/** Reads a link, the code from a link, or the text of a file. Returns null for an ordinary resume export. */
export async function readShared(text) {
  text = text.trim();
  let o; try {
    const code = /(?:#\/[vc]\/)([\w-]+)/.exec(text)?.[1];
    o = JSON.parse(code ? new TextDecoder().decode(await pump(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))) : text);
  } catch { throw new Error(BAD); }
  if (o?.app !== 'ResumeCooker') throw new Error(BAD);
  if (!o.kind) return null;
  const id = String(o.id ?? ''), title = String(o.title ?? '').slice(0, 80);
  if (!/^\w{1,40}$/.test(id)) throw new Error(BAD);
  try { if (o.kind === 'review') return { kind: 'review', id, title, data: normalize(o.data) }; } catch { throw new Error(BAD); }
  if (o.kind === 'reply') return { kind: 'reply', id, title, notes: cleanNotes(o.notes) };
  throw new Error(BAD);
}
export const mergeNotes = (old = [], more) => cleanNotes([...old.filter((n) => !more.some((m) => m.id === n.id)), ...more]);

/** Where a comment belongs now: its own field, or wherever that text has moved to. */
export function locate(note, fields, read) {
  const want = plain(note.q), same = (p) => plain(read(p)) === want;
  if (fields.includes(note.p) && same(note.p)) return note.p;
  return (want && fields.find(same)) || null;
}
export async function copyText(input) {
  try { await navigator.clipboard.writeText(input.value); } catch { input.focus(); input.select(); if (!document.execCommand('copy')) return toast('Press and hold the link to copy it'); }
  toast('Link copied. Paste it in a message.');
}
