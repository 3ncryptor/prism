import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import styles from "./page.module.css";

/** Next.js's own 404 page has a style tag without a nonce, which our content security policy blocks. */
export default function NotFound() {
  return (
    <main className={styles.page}>
      <EmptyState title="Page not found" action={<ButtonLink href="/">Back to Prism</ButtonLink>}>
        The link may be old, or the address has a typing mistake.
      </EmptyState>
    </main>
  );
}
