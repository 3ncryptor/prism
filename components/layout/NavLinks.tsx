"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Building2,
  ChartNoAxesColumn,
  CircleCheck,
  FileText,
  ListTodo,
  SlidersHorizontal,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

/** Named here, because a server component can't pass a drawing function to the browser. */
const ICONS = {
  today: ListTodo,
  companies: Building2,
  students: UsersRound,
  dashboard: ChartNoAxesColumn,
  quality: Activity,
  settings: SlidersHorizontal,
  resumes: FileText,
  facts: UserRound,
  results: CircleCheck,
} satisfies Record<string, LucideIcon>;

export interface NavItem {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  /** Pages elsewhere that belong to this link, such as "/student/resumes". */
  covers?: string;
}

interface NavLinksProps {
  items: NavItem[];
  /** `side` is a column on a computer, `top` a row. On a phone both are a bar at the bottom of the screen. */
  place: "side" | "top";
}

const PHONE_BAR =
  "max-frame:fixed max-frame:inset-x-0 max-frame:bottom-0 max-frame:z-30 max-frame:grid max-frame:h-(--tabbar) max-frame:auto-cols-fr " +
  "max-frame:grid-flow-col max-frame:border-t max-frame:border-line max-frame:bg-(--glass) max-frame:pb-[env(safe-area-inset-bottom)] " +
  "max-frame:backdrop-blur-xl max-frame:backdrop-saturate-150 print:hidden";

const LINK =
  "flex items-center rounded-lg text-soft no-underline transition-colors duration-150 hover:no-underline aria-[current]:text-ink " +
  "frame:h-8 frame:gap-2 frame:px-2 frame:hover:bg-hover frame:hover:text-ink frame:aria-[current]:bg-press frame:aria-[current]:font-medium " +
  "max-frame:flex-col max-frame:justify-center max-frame:gap-1 max-frame:text-small max-frame:font-medium max-frame:aria-[current]:text-accent " +
  "max-frame:-outline-offset-2";

/** The first item is the home page of its area, so it is current only on an exact match. */
export function NavLinks({ items, place }: NavLinksProps) {
  const pathname = usePathname();
  const isCurrent = ({ href, covers }: NavItem, index: number) =>
    pathname === href || (index > 0 && pathname.startsWith(`${href}/`)) || (covers !== undefined && pathname.startsWith(`${covers}/`));

  return (
    <nav aria-label="Main" className={`${PHONE_BAR} ${place === "side" ? "frame:grid frame:gap-1" : "frame:flex frame:gap-1"}`}>
      {items.map((item, index) => {
        const Icon = ICONS[item.icon];
        return (
          <Link key={item.href} href={item.href} aria-current={isCurrent(item, index) ? "page" : undefined} className={LINK}>
            <Icon
              aria-hidden="true"
              className={`flex-none max-frame:size-5 frame:size-4 ${place === "top" ? "frame:hidden" : ""}`}
              strokeWidth={1.75}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
