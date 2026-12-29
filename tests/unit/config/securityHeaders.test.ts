import { buildPageCsp } from "@/lib/config/securityHeaders";

describe("buildPageCsp", () => {
  const live = buildPageCsp("abc123", { isDev: false });

  it("allows only scripts and styles that carry the nonce", () => {
    expect(live).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(live).toContain("style-src 'self' 'nonce-abc123';");
    expect(live.match(/unsafe-[a-z]+/g)).toEqual(["unsafe-inline"]);
    expect(live).toContain("style-src-attr 'unsafe-inline'");
  });

  it("denies frames, plugins, a changed base address and forms to other sites", () => {
    for (const rule of ["frame-ancestors 'none'", "worker-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) {
      expect(live).toContain(rule);
    }
  });

  it("allows eval only in development, where React needs it", () => {
    expect(buildPageCsp("abc123", { isDev: true })).toContain("'unsafe-eval'");
  });
});
