import type { ComponentProps } from "react";
import Link from "next/link";
import styles from "./Button.module.css";

interface Look {
  /** `main` is the one filled button a screen may have. `text` looks like a link. */
  look?: "main" | "plain" | "text";
  /** Fills the width of its column. */
  wide?: boolean;
}

function classFor({ look = "plain", wide = false }: Look): string {
  return [styles.button, look !== "plain" && styles[look], wide && styles.wide].filter(Boolean).join(" ");
}

export function Button({ look, wide, type = "button", ...props }: ComponentProps<"button"> & Look) {
  return <button type={type} className={classFor({ look, wide })} {...props} />;
}

/** Goes to another page. Use `Button` for anything that changes something. */
export function ButtonLink({ look, wide, ...props }: ComponentProps<typeof Link> & Look) {
  return <Link className={classFor({ look, wide })} {...props} />;
}
