// Sends one-time codes through Brevo's web API (many hosts block normal SMTP email).
const KEY = process.env.BREVO_API_KEY, FROM = process.env.MAIL_FROM;
const URL_ = process.env.MAIL_API ?? 'https://api.brevo.com/v3/smtp/email';
export const mailOn = Boolean(KEY && FROM);
if (Boolean(KEY) !== Boolean(FROM)) throw new Error('Set both BREVO_API_KEY and MAIL_FROM, or neither');

export async function sendCode(to, code, kind) {
  const why = kind === 'reset' ? 'reset your ResumeCooker password' : 'finish creating your ResumeCooker account';
  const after = 'It works for 15 minutes. If you did not ask for this, ignore this email.';
  const r = await fetch(URL_, {
    method: 'POST', signal: AbortSignal.timeout(10_000),
    headers: { 'api-key': KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'ResumeCooker', email: FROM }, to: [{ email: to }], subject: `${code} is your ResumeCooker code`,
      textContent: `Use the code ${code} to ${why}. ${after}`,
      htmlContent: `<p>Use this code to ${why}:</p><p style="font-size:28px;letter-spacing:4px"><b>${code}</b></p><p>${after}</p>`,
    }),
  });
  if (!r.ok) throw new Error(`Email service answered ${r.status}`); // never log the code or the address
}
