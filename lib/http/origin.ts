const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * True for reads, and for changes sent by a page on the same host. Browsers
 * always send `Origin` with a change and a page can't fake it, so another site
 * can't use a signed-in person's cookies. A missing `Origin` is refused.
 * This is the comparison Next.js makes for server actions.
 */
export function isSameOriginChange(request: Request): boolean {
  if (READ_METHODS.has(request.method)) return true;

  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host || !URL.canParse(origin)) return false;
  return new URL(origin).host === host;
}
