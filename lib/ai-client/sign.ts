import { createHash, createHmac, randomUUID } from "node:crypto";
import type { UserRole } from "@/lib/schemas/user";

/** Who the call is for. SYSTEM is the web app itself, for example when it starts the job runner. */
export interface Actor {
  id: string;
  role: UserRole | "SYSTEM";
}

export interface Call {
  method: string;
  /** With its query, exactly as sent. */
  path: string;
  body: string;
  actor: Actor;
}

// ai/prism/api/security.py refuses anything else.
const ACTOR_ID_FORMAT = /^[A-Za-z0-9_-]{1,64}$/;

/** The rule is in buildPlan.md section 24.3. Python must give the same result: tests/fixtures/signed-calls.json. */
export function signCall(secret: string, call: Call & { time: string; nonce: string }): string {
  const bodyHash = createHash("sha256").update(call.body).digest("hex");
  const text = [call.time, call.nonce, call.method, call.path, bodyHash, call.actor.id, call.actor.role].join("\n");
  return createHmac("sha256", secret).update(text).digest("hex");
}

export function signedHeaders(secret: string, call: Call): Record<string, string> {
  if (!ACTOR_ID_FORMAT.test(call.actor.id)) throw new Error("The actor ID has characters that can't be signed");
  const time = String(Math.floor(Date.now() / 1000));
  const nonce = randomUUID();
  return {
    "x-prism-time": time,
    "x-prism-nonce": nonce,
    "x-prism-actor-id": call.actor.id,
    "x-prism-actor-role": call.actor.role,
    "x-prism-signature": signCall(secret, { ...call, time, nonce }),
  };
}
