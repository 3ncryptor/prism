import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Prism", template: "%s | Prism" },
  description: "Match student resumes to job descriptions, with proof for every mark.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Renders every page on request. A page built ahead of time has no nonce, so its scripts would be blocked.
  await connection();

  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
