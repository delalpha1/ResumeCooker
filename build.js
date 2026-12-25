// Packs the site into one file, dist/index.html, that works on GitHub Pages and when opened from disk.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { FONTS } from './src/shared/render.js';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(at(p), 'utf8');
const fonts = Object.keys(FONTS).flatMap((f) => ['400', '400-italic', '700', '700-italic'].flatMap((w) => {
  const faces = read(`node_modules/@fontsource/${f}/${w}.css`).match(/@font-face\s*{[^}]*}/g).filter((x) => /-latin(-ext)?-\d/.test(x));
  if (!faces.length) throw new Error(`No fonts found for ${f} ${w}`);
  return faces.map((x) => {
    const file = /files\/([\w-]+\.woff2)/.exec(x)[1];
    return x.replace(/src:[^;]*;/, `src:url(data:font/woff2;base64,${readFileSync(at(`node_modules/@fontsource/${f}/files/${file}`)).toString('base64')}) format('woff2');`).replace(/font-display:\s*swap/, 'font-display:block');
  });
})).join('\n');

const { outputFiles: [js] } = await build({ entryPoints: [at('src/app.js')], bundle: true, write: false, format: 'iife', minify: true, charset: 'utf8', target: 'es2022', loader: { '.png': 'dataurl', '.svg': 'dataurl' } });
const script = `\n${js.text}`;
const csp = `default-src 'none'; script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src https://abacus.jasoncameron.dev; base-uri 'none'; form-action 'none'`;
const fill = { CSP: `<meta http-equiv="Content-Security-Policy" content="${csp}">`, ICON: `<link rel="icon" href="data:image/svg+xml;base64,${readFileSync(at('src/icon.svg')).toString('base64')}">`, STYLE: `<style>\n${fonts}\n${read('src/sheet.css')}\n${read('src/app.css')}</style>`, SCRIPT: `<script>${script}</script>` };
const html = read('src/index.html').replace(/\r\n/g, '\n').replace(/<!--(\w+)-->/g, (_, k) => fill[k])
  .replace('<head>', `<!-- Bundled fonts: ${Object.values(FONTS).map((f) => /'(.*?)'/.exec(f.css)[1]).join(', ')}, under the SIL Open Font License 1.1 (https://openfontlicense.org) -->\n<head>`);
mkdirSync(at('dist'), { recursive: true });
writeFileSync(at('dist/index.html'), html); writeFileSync(at('dist/.nojekyll'), '');
console.log(`dist/index.html, ${(html.length / 1e6).toFixed(1)} MB`);
