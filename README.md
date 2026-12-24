# ResumeCooker

Making lives easier for IITM students by allowing partially automated resume formatting instead of students having to struggle with Word and moving around text pixel by pixel.

**Use it: https://delalpha1.github.io/ResumeCooker/**

- Create, reopen, duplicate and delete resumes. No account needed
- A short details form fills in the header and the first education row
- Add boxes with one click: section headings, roles with points, several roles under one organisation, highlight strips, course grids, skills rows, project titles, tables and more
- Bold, italic, links, text size, five fonts, colours, spacing, line thickness and automatic footnote numbers
- Shows how full the page is, can tighten it to fit one page, and saves an A4 PDF through the browser's print window

## Where resumes are kept

Only in the student's own browser, on that computer. Nothing is uploaded, and the page is blocked from contacting any other site. Clearing the browser's site data deletes the resumes, so use **Export** to keep a backup or move to another computer, and **Import file** to bring it back.

**Download for offline use** saves the whole site as one HTML file that works without internet. Resumes made in the downloaded file and on the website are kept separately.

## Change it

You need [Node.js](https://nodejs.org) 24 or newer.

```
npm install
npm run build
```

Then open `dist/index.html`. `npm test` builds the site and tests it, using Chrome, Edge or Chromium when one is installed. `npm run publish-site` builds it and puts it on the `gh-pages` branch, which GitHub Pages serves.

## How it is built

`src/shared/render.js` turns a saved resume into the page. The editor and the PDF both use it with `src/sheet.css`, so they stay the same. `src/editor.js` is the editor, `src/store.js` saves, imports and exports, and `build.js` packs everything into one file.

Never commit real student resumes. `BestResumes/`, `data/` and all PDFs are ignored by git.

Fonts are open alternatives with the same letter widths as Calibri, Arial, Times New Roman and Cambria, plus Lato.
