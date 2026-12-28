import { isSameOriginChange } from "@/lib/http/origin";

function request(method: string, headers: Record<string, string>) {
  return new Request("http://internal:3000/api/x", { method, headers });
}

describe("isSameOriginChange", () => {
  it.each(["GET", "HEAD"])("does not check %s", (method) => {
    expect(isSameOriginChange(request(method, { host: "prism.test", origin: "https://evil.test" }))).toBe(true);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("accepts %s from the same host", (method) => {
    expect(isSameOriginChange(request(method, { host: "prism.test", origin: "https://prism.test" }))).toBe(true);
  });

  it("prefers the host the proxy in front of the app was asked for", () => {
    const headers = { host: "internal:3000", "x-forwarded-host": "prism.test", origin: "https://prism.test" };
    expect(isSameOriginChange(request("POST", headers))).toBe(true);
  });

  it.each([
    ["another site", { host: "prism.test", origin: "https://evil.test" }],
    ["another port", { host: "prism.test", origin: "https://prism.test:8443" }],
    ["a subdomain", { host: "prism.test", origin: "https://a.prism.test" }],
    ["a hidden origin", { host: "prism.test", origin: "null" }],
    ["no origin", { host: "prism.test" }],
    ["no host", { origin: "https://prism.test" }],
  ])("refuses a change from %s", (_name, headers) => {
    expect(isSameOriginChange(request("POST", headers as Record<string, string>))).toBe(false);
  });
});
