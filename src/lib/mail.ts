import "server-only";

/**
 * Sends email through Resend's HTTP API (https://resend.com), so no mail
 * library is needed. Set RESEND_API_KEY and MAIL_FROM in .env.local.
 *
 * Without a key the email is printed to the server console instead, so
 * Forgot password can still be tried out locally.
 */
export async function sendMail({ to, subject, text }: { to: string; subject: string; text: string }): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`\n[mail] RESEND_API_KEY is not set, so this email was not sent.\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM || "Farm Management <onboarding@resend.dev>", to, subject, text }),
    // Give up rather than hang if Resend doesn't answer.
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    // Logged, not shown: the page never says whether an email went out.
    console.error(`[mail] Resend refused the email (${res.status}): ${await res.text()}`);
  }
}
