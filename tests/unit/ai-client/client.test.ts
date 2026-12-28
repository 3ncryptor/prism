import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { AiServiceError, getAiHealth } from "@/lib/ai-client/client";

describe("getAiHealth", () => {
  let server: Server;
  let reply: { status: number; body: string };
  const originalUrl = process.env.AI_SERVICE_URL;

  beforeAll(async () => {
    server = createServer((_request, response) => {
      response.writeHead(reply.status, { "content-type": "application/json" }).end(reply.body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    process.env.AI_SERVICE_URL = originalUrl;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it("returns the checked answer", async () => {
    reply = { status: 200, body: '{"status":"degraded","database":"down"}' };

    await expect(getAiHealth()).resolves.toEqual({ status: "degraded", database: "down" });
  });

  it.each([
    ["an error status", { status: 500, body: "{}" }],
    ["an answer that is not JSON", { status: 200, body: "<html>" }],
    ["an answer with the wrong shape", { status: 200, body: '{"status":"great"}' }],
  ])("rejects %s", async (_name, badReply) => {
    reply = badReply;

    await expect(getAiHealth()).rejects.toThrow(AiServiceError);
  });
});
