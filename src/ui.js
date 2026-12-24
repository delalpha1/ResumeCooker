import logoData from './iitm-logo.png';
import icon from './icon.svg';

// A short blob address keeps the 40 KB picture out of every redraw.
const [head, b64] = logoData.split(',');
export const LOGO_BYTES = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export const LOGO = URL.createObjectURL(new Blob([LOGO_BYTES], { type: /:(.*?);/.exec(head)[1] }));

export function toast(msg, ms = 3500) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}

export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type: 'application/json' })); a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export const fileName = (s) => s.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '_') || 'resume';

// Colours picked lately, on this browser.
const KEY = 'resumecooker:colours';
export function recentColours() { try { return JSON.parse(localStorage.getItem(KEY)).filter((c) => /^#[\dA-F]{6}$/.test(c)).slice(0, 7); } catch { return []; } }
export function addRecent(c) { c = c.toUpperCase(); try { localStorage.setItem(KEY, JSON.stringify([c, ...recentColours().filter((x) => x !== c)].slice(0, 7))); } catch { /* only a convenience */ } }

/** The website's own logo and name. The IITM logo belongs on resumes only. */
export const BRAND = `<img src="${icon.replaceAll('"', '%22')}" alt=""><b>ResumeCooker</b>`;
