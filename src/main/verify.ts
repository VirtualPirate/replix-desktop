// Verify email to download (VERIFY_EMAIL_TO_DOWNLOAD): the backend emails a magic link and the renderer's
// dialog asks checkLink every 3 s until it's clicked. Main makes the calls and keeps the verified email.
import * as db from "./db";

const API_URL = process.env.REPLIX_API_URL ?? "https://api.replix.pro";
const OFFLINE = "Replix couldn’t reach its server. Check your connection, then try again.";

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** This computer's verified email, or null. */
export const verifiedEmail = () => db.verifiedEmail();

/** POST /api/email-verification (`email`: trimmed, lower-cased). Throws the line the dialog shows. */
export async function sendLink(email: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/email-verification`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {
    throw new Error(OFFLINE);
  });
  if (res.ok) return;
  if (res.status === 400) throw new Error("Enter a full email address, like you@company.com.");
  // 429: { code: "RATE_LIMITED", details: { retryAfterSeconds } }
  const wait = res.status === 429 ? ((await res.json().catch(() => null)) as { details?: { retryAfterSeconds?: unknown } } | null)?.details?.retryAfterSeconds : null;
  if (typeof wait === "number") throw new Error(`Too many tries. Try again in ${wait < 60 ? plural(wait, "second") : plural(Math.ceil(wait / 60), "minute")}.`);
  throw new Error("Replix couldn’t send the email. Try again in a moment.");
}

/** GET /api/email-verification?email=: whether the link was clicked. Never throws: any failure is false. True saves the email. */
export async function checkLink(email: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/api/email-verification?email=${encodeURIComponent(email)}`, { signal: AbortSignal.timeout(10_000) });
    const verified = res.ok && ((await res.json()) as { data?: { verified?: unknown } }).data?.verified === true;
    if (verified) db.setVerifiedEmail(email);
    return verified;
  } catch {
    return false;
  }
}
