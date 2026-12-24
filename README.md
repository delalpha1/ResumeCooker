# ResumeCooker

Making lives easier for IITM students by allowing partially automated resume formatting instead of students having to struggle with Word and moving around text pixel by pixel.

Students build a one-page resume in the institute's usual format on this website.

- Log in with a smail address and password, then create, reopen, duplicate or delete resumes
- A short details form fills in the header and the first education row
- Add boxes with one click: section headings, roles with points, several roles under one organisation, highlight strips, course grids, skills rows, project titles, tables and more
- Bold, italic, links, text size, five fonts, colours, spacing, line thickness and automatic footnote numbers
- Shows how full the page is, can tighten it to fit one page, and downloads an A4 PDF that matches the screen

## Run it

You need [Node.js](https://nodejs.org) 24 or newer, and Chrome, Edge or Chromium for the PDF download.

```
npm install
npm start
```

Then open http://localhost:3000. Run the tests with `npm test`.

## Settings

| Variable | Meaning | Default |
| --- | --- | --- |
| `PORT`, `HOST` | Where the site listens | `3000`, `127.0.0.1` |
| `DB_PATH` | The database file. Back this up | `data/resumes.db` |
| `CHROME_PATH` | The browser used to make PDFs | found automatically |
| `BREVO_API_KEY`, `MAIL_FROM` | Turns on emailed codes for sign-up and password reset, sent through [Brevo](https://www.brevo.com). `MAIL_FROM` is the sender address | off |
| `TRUST_PROXY` | Set to `1` behind a hosting service, so login limits see each visitor's address | off |
| `COOKIE_SECURE` | Set to `1` when the site is served over https | off |

## Putting it online

- Without the email settings, sign-ups are not confirmed. The site therefore refuses to start on a public address until they are set.
- The `Dockerfile` installs everything, including Chromium for the PDFs. Mount a permanent disk at `/data`, or every account and resume is lost on each update. It has not been built or tried on a host yet.
- Back up `/data/resumes.db`. It holds students' personal details.

## How it is built

`public/shared/render.js` turns a saved resume into the page. The editor and the PDF both use it with `public/sheet.css`, so they stay the same. `public/editor.js` is the editor, `server.js` handles accounts and saving, `mail.js` sends codes, and `pdf.js` prints the page.

Never commit real student resumes. `BestResumes/`, `data/` and all PDFs are ignored by git.

Fonts are open alternatives with the same letter widths as Calibri, Arial, Times New Roman and Cambria, plus Lato.
