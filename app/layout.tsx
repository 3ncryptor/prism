import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { ServiceWorker } from "@/components/install/ServiceWorker";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Prism", template: "%s | Prism" },
  description: "Match student resumes to job descriptions, with proof for every mark.",
  appleWebApp: { capable: true, title: "Prism", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f9fbfc" },
    { media: "(prefers-color-scheme: dark)", color: "#10171d" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Renders every page on request. A page built ahead of time has no nonce, so its scripts would be blocked.
  await connection();

  return (
    <html lang="en">
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
