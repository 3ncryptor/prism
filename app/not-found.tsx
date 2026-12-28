import Link from "next/link";

/** Next.js's own 404 page has a style tag without a nonce, which our content security policy blocks. */
export default function NotFound() {
  return (
    <main>
      <h1>Page not found</h1>
      <Link href="/">Back to Prism</Link>
    </main>
  );
}
