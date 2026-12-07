/**
 * Access to the admin UI: one shared password from ADMIN_PASSWORD.
 * Without the variable the admin is open in development and disabled in production.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE = "tree_admin";
const MAX_AGE = 60 * 60 * 24 * 7;

export function adminMode(): "open" | "password" | "disabled" {
  if (process.env.ADMIN_PASSWORD) return "password";
  return process.env.NODE_ENV === "production" ? "disabled" : "open";
}

/** The session token is derived from the password, so changing it signs everyone out. */
function token(password: string): string {
  return createHmac("sha256", password).update("tree-admin-session").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function isAdmin(): Promise<boolean> {
  const mode = adminMode();
  if (mode !== "password") return mode === "open";
  const value = (await cookies()).get(COOKIE)?.value;
  return value !== undefined && safeEqual(value, token(process.env.ADMIN_PASSWORD!));
}

/** Call at the top of every admin page and server action. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin/login");
}

export async function signIn(password: string): Promise<boolean> {
  if (adminMode() !== "password") return false;
  const expected = token(process.env.ADMIN_PASSWORD!);
  if (!safeEqual(token(password), expected)) return false;
  (await cookies()).set(COOKIE, expected, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: MAX_AGE,
  });
  return true;
}

export async function signOut(): Promise<void> {
  (await cookies()).set(COOKIE, "", { path: "/admin", maxAge: 0 });
}
