"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/lib/auth/config";
import { resendVerification } from "@/lib/services/signupService";
import { checkResendVerificationLimit, RateLimitExceededError } from "@/lib/services/rateLimitService";
import { getClientIp } from "@/lib/http/getClientIp";

export async function authenticate(formData: FormData) {
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof CredentialsSignin && error.code === "email-not-verified") {
      redirect("/sign-in?error=2");
    }
    if (error instanceof CredentialsSignin && error.code === "too-many-attempts") {
      redirect("/sign-in?error=3");
    }
    if (error instanceof AuthError) {
      redirect("/sign-in?error=1");
    }
    throw error;
  }
}

export async function resendVerificationAction(formData: FormData) {
  const email = formData.get("email");
  if (typeof email === "string" && email) {
    try {
      const ip = getClientIp({ headers: await headers() });
      await checkResendVerificationLimit(email, ip);
      await resendVerification(email);
    } catch (error) {
      if (!(error instanceof RateLimitExceededError)) throw error;
    }
  }
  redirect("/sign-in?resent=1");
}
