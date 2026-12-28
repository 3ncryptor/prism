import type { ReactNode } from "react";
import Link from "next/link";
import styles from "./Crumb.module.css";

interface CrumbProps {
  /** The page above this one. */
  href: string;
  label: string;
  children: ReactNode;
}

/** A page title that starts with the way back up: "Companies / Acme". */
export function Crumb({ href, label, children }: CrumbProps) {
  return (
    <>
      <Link href={href} className={styles.link}>
        {label}
      </Link>{" "}
      <span className="muted">/</span> {children}
    </>
  );
}
