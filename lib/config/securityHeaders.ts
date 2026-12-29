/**
 * Content security policy for pages, after Next.js's own guide. A script or
 * style runs only if it carries this request's nonce. Next.js reads the nonce
 * from this header and adds it to its own tags.
 *
 * The guide's `upgrade-insecure-requests` is left out: everything is loaded
 * from this site, and Strict-Transport-Security already keeps it on HTTPS.
 */
export function buildPageCsp(nonce: string, { isDev }: { isDev: boolean }): string {
  return [
    "default-src 'self'",
    // React uses eval for error details, in development only.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // The development tools add style tags without a nonce.
    `style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // React writes `style={{ width }}` into the page as an attribute, which can't carry a nonce.
    // Attributes can't load anything or run code.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // The service worker, public/sw.js. Without this line the browser would judge it by script-src.
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
