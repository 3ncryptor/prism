import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Don't tell visitors which framework this is.
  poweredByHeader: false,
  // Next.js would otherwise add a block to AGENTS.md telling coding agents to
  // follow upgrade prompts from its CLI. Upgrades here are planned by hand.
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Browsers ignore this over plain HTTP. The page CSP needs a new nonce each time, so it is set in proxy.ts.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        // API answers are data and downloads. If a browser opens one as a page, nothing in it may run.
        source: "/api/:path*",
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }],
      },
    ];
  },
};

export default nextConfig;
