import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import { AiServiceError, callAi, getAiHealth, wakeAi } from "@/lib/ai-client/client";
import { signCall } from "@/lib/ai-client/sign";

const SECRET = "a".repeat(32);
const OLD_SECRET = "b".repeat(32);

describe("AI service client", () => {
  let server: Server;
  let reply: { status: number; body: string; delayMs?: number };
  let received: { method?: string; url?: string; headers: IncomingHttpHeaders; body: string };
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    server = createServer(async (request, response) => {
      let body = "";
      for await (const chunk of request) body += chunk;
      received = { method: request.method, url: request.url, headers: request.headers, body };
      if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
      response.writeHead(reply.status, { "content-type": "application/json", location: "/elsewhere" }).end(reply.body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env.AI_SERVICE_SECRET = `${SECRET},${OLD_SECRET}`;
  });

  afterAll(async () => {
    process.env = originalEnv;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  describe("getAiHealth", () => {
    it("returns the checked answer without a signature", async () => {
      reply = { status: 200, body: '{"status":"degraded","database":"down"}' };

      await expect(getAiHealth()).resolves.toEqual({ status: "degraded", database: "down" });
      expect(received.headers["x-prism-signature"]).toBeUndefined();
    });

    it.each([
      ["an error status", { status: 500, body: "{}" }],
      ["an answer that is not JSON", { status: 200, body: "<html>" }],
      ["an answer with the wrong shape", { status: 200, body: '{"status":"great"}' }],
      ["a redirect", { status: 307, body: "" }],
    ])("rejects %s", async (_name, badReply) => {
      reply = badReply;

      await expect(getAiHealth()).rejects.toThrow(AiServiceError);
    });
  });

  describe("wakeAi", () => {
    it("asks for the service's health and doesn't throw when that fails", async () => {
      received = undefined as unknown as typeof received;
      reply = { status: 500, body: "{}" };

      await expect(wakeAi()).resolves.toBeUndefined();
      expect(received.url).toBe("/internal/health");
    });
  });

  describe("callAi", () => {
    const answerSchema = z.object({ status: z.enum(["ok", "degraded"]), database: z.enum(["ok", "down"]) });
    const call = () =>
      callAi("get", "/internal/health", { actor: { id: "officer1", role: "ADMIN" }, schema: answerSchema, timeoutMs: 1_000 });

    it("signs what it sends with the first secret", async () => {
      reply = { status: 200, body: '{"status":"ok","database":"ok"}' };

      await expect(call()).resolves.toEqual({ status: "ok", database: "ok" });

      const { headers } = received;
      expect(headers["x-prism-signature"]).toBe(
        signCall(SECRET, {
          time: String(headers["x-prism-time"]),
          nonce: String(headers["x-prism-nonce"]),
          method: "GET",
          path: "/internal/health",
          body: "",
          actor: { id: "officer1", role: "ADMIN" },
        }),
      );
    });

    it("passes on the service's error code, status and fields", async () => {
      reply = {
        status: 400,
        body: '{"ok":false,"error":{"code":"INVALID","message":"Some of the input is not valid","fields":{"rules.cgpa":"too big"}}}',
      };

      await expect(call()).rejects.toMatchObject({
        name: "AiServiceError",
        code: "INVALID",
        status: 400,
        message: "Some of the input is not valid",
        fields: { "rules.cgpa": "too big" },
      });
    });

    it("reports a slow service as unavailable", async () => {
      reply = { status: 200, body: "{}", delayMs: 2_000 };

      await expect(call()).rejects.toMatchObject({ code: "UNAVAILABLE", status: null });
    });

    it("does not compile with an unknown path or a schema that differs from the service", () => {
      const actor = { id: "officer1", role: "ADMIN" } as const;
      // @ts-expect-error: no such route
      const unknownPath = () => callAi("get", "/internal/nowhere", { actor, schema: answerSchema });
      // @ts-expect-error: the service has no such field
      const wrongSchema = () => callAi("get", "/internal/health", { actor, schema: z.object({ up: z.boolean() }) });

      expect([unknownPath, wrongSchema]).toHaveLength(2);
    });

    it("names the variable when the secret is missing", async () => {
      process.env.AI_SERVICE_SECRET = "";

      await expect(call()).rejects.toThrow(/AI_SERVICE_SECRET/);
      process.env.AI_SERVICE_SECRET = SECRET;
    });
  });
});
