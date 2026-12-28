import type { UserRole } from "@/lib/schemas/user";

/** Who the mocked `getSession` says is signed in. Null is a visitor. */
export const signedIn: { user: { id: string; role: UserRole } | null } = { user: null };

const HOST = "prism.test";

/** A request as the browser sends it from one of our own pages. */
export function request(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set("host", HOST);
  headers.set("origin", `https://${HOST}`);
  return new Request(`https://${HOST}${path}`, { ...init, headers });
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
  headers: { "content-type": "application/json" },
});

export function uploadForm(data: Uint8Array | null, role = "SDE", fileName = "asha_verma.pdf"): RequestInit {
  const body = new FormData();
  body.set("role", role);
  if (data) body.set("file", new File([Buffer.from(data)], fileName, { type: "application/pdf" }));
  return { method: "POST", body };
}
