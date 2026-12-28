"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/lib/auth/config";

export interface SignInState {
  problem: "WRONG" | "BLOCKED" | "UNVERIFIED" | null;
  /** Given back so the person doesn't have to type it again. */
  email: string;
}

/** On success `signIn` redirects, which Next.js does by throwing, so this only returns a problem. */
export async function authenticate(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const typedEmail = formData.get("email");
  const email = typeof typedEmail === "string" ? typedEmail : "";

  try {
    await signIn("credentials", { email, password: formData.get("password"), redirectTo: "/" });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    const code = error instanceof CredentialsSignin ? error.code : null;
    if (code === "email-not-verified") return { problem: "UNVERIFIED", email };
    if (code === "too-many-attempts") return { problem: "BLOCKED", email };
    return { problem: "WRONG", email };
  }
  return { problem: null, email };
}
