// Counts each browser once with Abacus, a free counting service. Only a bare "someone opened the site"
// is sent: no resume, name or page address. Copies opened from disk or hosted elsewhere are not counted.
export const COUNTER = 'https://abacus.jasoncameron.dev';
const HOME = 'https://delalpha1.github.io', KEY = 'resumecooker:counted';
let asked = null;

async function ask() {
  try {
    const seen = localStorage.getItem(KEY);
    const r = await fetch(`${COUNTER}/${seen ? 'get' : 'hit'}/resumecooker-site/visitors`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!r.ok) return null;
    const { value } = await r.json();
    if (!Number.isSafeInteger(value) || value < 1) return null;
    if (!seen) localStorage.setItem(KEY, '1');
    return value;
  } catch { return null; } // the site works the same without it
}
export const counted = () => location.origin === HOME;
export const visitors = () => (counted() ? (asked ??= ask()) : Promise.resolve(null));
