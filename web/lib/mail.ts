// Server only. The site's few emails, through Resend. Without a key the site offers Google sign-in only.
const { RESEND_API_KEY, MAIL_FROM } = process.env;
export const canMail = !!(RESEND_API_KEY && MAIL_FROM);

const HOUR = 36e5, PER_PERSON = 4, PER_DAY = 60; // Nobody can be flooded, and the blog's alerts on the same Resend account keep their share.
const sent: { to: string; at: number }[] = [];
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** One message with one button. Nothing a visitor typed goes into it, so it cannot carry someone else's words. */
export async function mail(to: string, { subject, lines, button, url, foot }: { subject: string; lines: string[]; button: string; url: string; foot: string }) {
  const now = Date.now(), person = to.toLowerCase();
  while (sent[0] && now - sent[0].at > 24 * HOUR) sent.shift();
  if (sent.length >= PER_DAY || sent.filter((s) => s.to === person && now - s.at < HOUR).length >= PER_PERSON) return console.warn("An email was held back by the sending limits.");
  sent.push({ to: person, at: now });
  const html = `<div style="max-width:30rem;margin:auto;padding:2rem 1rem;font:16px/1.6 system-ui,sans-serif;color:#13233f"><p style="font-size:1.2rem;font-weight:800">North Tours</p>${lines.map((l) => `<p>${escape(l)}</p>`).join("")}<p style="margin:1.8rem 0"><a href="${escape(url)}" style="background:#f39a64;color:#0c1a33;padding:.85rem 1.5rem;border-radius:.75rem;font-weight:700;text-decoration:none">${escape(button)}</a></p><p style="color:#54617b;font-size:.9rem">${escape(foot)}</p></div>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html, text: [...lines, `${button}: ${url}`, foot].join("\n\n") }),
  });
  if (!response.ok) throw new Error(`The email could not be sent (${response.status}).`);
}
