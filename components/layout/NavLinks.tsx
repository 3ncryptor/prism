"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
}

interface NavLinksProps {
  items: NavItem[];
  className: string;
}

/** The first item is the home page of its area, so it is current only on an exact match. */
export function NavLinks({ items, className }: NavLinksProps) {
  const pathname = usePathname();
  const isCurrent = (href: string, index: number) =>
    pathname === href || (index > 0 && pathname.startsWith(`${href}/`));

  return (
    <nav aria-label="Main" className={className}>
      {items.map(({ href, label }, index) => (
        <Link key={href} href={href} aria-current={isCurrent(href, index) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
