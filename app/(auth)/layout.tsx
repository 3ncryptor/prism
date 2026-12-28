import type { ReactNode } from "react";
import Link from "next/link";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main>
      <Link href="/">Prism</Link>
      {children}
    </main>
  );
}
