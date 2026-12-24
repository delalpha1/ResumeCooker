import logoData from './iitm-logo.png';

// A short blob address keeps the 40 KB picture out of every redraw.
const [head, b64] = logoData.split(',');
export const LOGO = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: /:(.*?);/.exec(head)[1] }));

export function toast(msg, ms = 3500) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}

export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export const fileName = (s) => s.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '_') || 'resume';
