// Staff login: one shared password, remembered with a signed cookie.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE = "staff";
const HOURS = 12;

/** The password lives in an environment variable, never in the code. */
function staffPassword(): string | null {
  const value = process.env.STAFF_PASSWORD;
  return value && value.length >= 12 ? value : null;
}

export const loginIsSetUp = () => staffPassword() !== null;

// Compares two strings without leaking how close a guess was through timing.
function same(a: string, b: string) {
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
}

// Only someone who knows the password (the server) can produce this signature.
const sign = (expires: string, key: string) => createHmac("sha256", key).update(expires).digest("hex");

export async function logIn(attempt: string): Promise<boolean> {
  const password = staffPassword();
  if (!password || !same(attempt, password)) {
    await new Promise((resolve) => setTimeout(resolve, 1000)); // slows down guessing
    return false;
  }
  const expires = String(Date.now() + HOURS * 3600 * 1000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires, password)}`, {
    httpOnly: true, // page scripts can't read it
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: HOURS * 3600,
    path: "/",
  });
  return true;
}

export async function logOut() {
  (await cookies()).delete(COOKIE);
}

export async function isStaff(): Promise<boolean> {
  const password = staffPassword();
  const [expires, signature] = (await cookies()).get(COOKIE)?.value.split(".") ?? [];
  if (!password || !expires || !signature) return false;
  return same(signature, sign(expires, password)) && Number(expires) > Date.now();
}
