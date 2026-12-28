import type { Metadata } from "next";
import { SignUpForm } from "@/app/(auth)/sign-up/SignUpForm";

export const metadata: Metadata = { title: "Create your account" };

export default function SignUpPage() {
  return <SignUpForm />;
}
