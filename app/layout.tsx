import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";
import { ServiceWorker } from "@/components/install/ServiceWorker";
import { StyleNonce } from "@/components/layout/StyleNonce";
import { readTheme, THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

const geist = localFont({ src: "./fonts/geist.woff2", weight: "100 900", variable: "--font-geist", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Prism", template: "%s | Prism" },
  description: "Match student resumes to job descriptions, with proof for every mark.",
  appleWebApp: { capable: true, title: "Prism", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // Lets the bar at the bottom reach the edge of phones with rounded screens. It keeps clear of the home line by itself.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eceef1" },
    { media: "(prefers-color-scheme: dark)", color: "#08090b" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Both make every page render on request. A page built ahead of time has no nonce, so its scripts would be blocked.
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const theme = readTheme(cookieStore.get(THEME_COOKIE)?.value);

  return (
    <html lang="en" className={geist.variable} data-theme={theme === "system" ? undefined : theme}>
      <body>
        <StyleNonce nonce={headerStore.get("x-nonce") ?? ""} />
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
