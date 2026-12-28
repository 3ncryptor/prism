"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
  /** Pages elsewhere that belong to this link, such as "/student/resumes". */
  covers?: string;
}

interface NavLinksProps {
  items: NavItem[];
  className: string;
}

/** The first item is the home page of its area, so it is current only on an exact match. */
export function NavLinks({ items, className }: NavLinksProps) {
  const pathname = usePathname();
  const isCurrent = ({ href, covers }: NavItem, index: number) =>
    pathname === href || (index > 0 && pathname.startsWith(`${href}/`)) || (covers !== undefined && pathname.startsWith(`${covers}/`));

  return (
    <nav aria-label="Main" className={className}>
      {items.map((item, index) => (
        <Link key={item.href} href={item.href} aria-current={isCurrent(item, index) ? "page" : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
