import type { Session } from "next-auth";
import { auth } from "@/lib/auth/config";

/** `auth()` has many overloads. This gives it one signature, so tests can mock it. */
export async function getSession(): Promise<Session | null> {
  return auth();
}
