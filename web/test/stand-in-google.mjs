// Loaded into the test server only (NODE_OPTIONS=--import): answers in place of Google's token endpoint, and keeps the
// emails that would go through Resend in the file TEST_MAILBOX.
// The "code" of a sign-in is the person's profile, so a test decides who signs in.
import { createSign, generateKeyPairSync } from "node:crypto";
import { appendFileSync } from "node:fs";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const encode = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://api.resend.com/")) { appendFileSync(process.env.TEST_MAILBOX, `${init.body}\n`); return Response.json({ id: "test" }); }
  if (url.startsWith("https://www.googleapis.com/oauth2/v3/certs")) return Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256", use: "sig" }] });
  if (!url.startsWith("https://oauth2.googleapis.com/token")) return real(input, init);
  const form = new URLSearchParams(String(init?.body ?? (await input.text())));
  const person = JSON.parse(Buffer.from(form.get("code"), "base64url").toString());
  const now = Math.floor(Date.now() / 1000);
  const body = `${encode({ alg: "RS256", kid: "test" })}.${encode({ iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, iat: now, exp: now + 3600, email_verified: true, picture: "https://example.test/p.jpg", ...person })}`;
  const id_token = `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
  return Response.json({ access_token: "secret-access", refresh_token: "secret-refresh", id_token, token_type: "Bearer", expires_in: 3600, scope: "openid email profile" });
};
