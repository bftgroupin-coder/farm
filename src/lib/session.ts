import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cacheLife } from "next/cache";
import { cookies } from "next/headers";

const COOKIE = "farm_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // two weeks

interface SessionPayload {
  uid: string;
  exp: number; // unix seconds
}

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    throw new Error("SESSION_SECRET is missing or too short. Set it in .env.local (see .env.example).");
  }
  return s;
}

function sign(body: string) {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

function encode(payload: SessionPayload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function decode(token: string): SessionPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as SessionPayload;
    if (typeof payload.uid !== "string" || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Private cache scope: reading the cookie and checking expiry against the clock
 * is request- and time-dependent, which is what "use cache: private" is for.
 * It is never stored on the server, only reused within the request / browser.
 */
export async function getSessionUserId(): Promise<string | null> {
  "use cache: private";
  cacheLife("minutes");
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? (decode(token)?.uid ?? null) : null;
}

export async function startSession(uid: string) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  (await cookies()).set(COOKIE, encode({ uid, exp }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}
