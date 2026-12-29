import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";

/** Next.js's own 404 page has a style tag without a nonce, which our content security policy blocks. */
export default function NotFound() {
  return (
    <main id="main" className="min-h-dvh bg-panel px-(--space-page) pt-16">
      <EmptyState isPage title="Page not found" action={<ButtonLink href="/">Back to Prism</ButtonLink>}>
        The link may be old, or the address has a typing mistake.
      </EmptyState>
    </main>
  );
}
