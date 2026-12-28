import examples from "../../fixtures/signed-calls.json";
import { signCall, signedHeaders, type Actor } from "@/lib/ai-client/sign";

const ACTOR: Actor = { id: "665f1c2ab1e4d3a2b1c0d9e8", role: "ADMIN" };
const CALL = { method: "POST", path: "/internal/jobs/run", body: "{}", actor: ACTOR } as const;

describe("signCall", () => {
  it.each(examples.cases)("matches the shared example: $name", (example) => {
    const signature = signCall(examples.secret, {
      time: example.time,
      nonce: example.nonce,
      method: example.method,
      path: example.path,
      body: example.body,
      actor: { id: example.actorId, role: example.actorRole as Actor["role"] },
    });

    expect(signature).toBe(example.signature);
  });
});

describe("signedHeaders", () => {
  it("uses a new nonce for every call and the time in seconds", () => {
    const first = signedHeaders(examples.secret, CALL);
    const second = signedHeaders(examples.secret, CALL);

    expect(first["x-prism-nonce"]).not.toBe(second["x-prism-nonce"]);
    expect(Math.abs(Number(first["x-prism-time"]) - Date.now() / 1000)).toBeLessThan(5);
  });

  it("refuses an actor ID the service would not accept", () => {
    expect(() => signedHeaders(examples.secret, { ...CALL, actor: { id: "a\nb", role: "ADMIN" } })).toThrow(/actor/);
  });
});
