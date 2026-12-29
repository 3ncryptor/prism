import Link from "next/link";

/** Three bars, the strongest first, that together make a prism. app/icon.svg is the same mark. */
export function Brand() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-medium font-semibold tracking-tight text-ink hover:no-underline">
      <svg width="22" height="22" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <g transform="translate(32 32) scale(1.1863) translate(-31.76 -30.8)" strokeWidth="11" strokeLinecap="round">
          <path d="M14.5 46.5l18.13-31.4" stroke="var(--data-1)" />
          <path d="M30.9 46.5l9.93-17.2" stroke="var(--data-2)" />
          <path d="M47.29 46.5l1.73-3" stroke="var(--data-3)" />
        </g>
      </svg>
      Prism
    </Link>
  );
}
