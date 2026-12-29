"use client";

import { startTransition, useState } from "react";
import Link from "next/link";
import { ChevronsUpDown, LogOut, UserRound } from "lucide-react";
import { signOutAction } from "@/components/layout/signOutAction";
import { Menu, MenuChoice, MenuItem, MenuLine } from "@/components/ui/Menu";
import { buildThemeCookie, readTheme, type Theme } from "@/lib/theme";

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "system", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function applyTheme(theme: Theme): void {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  document.cookie = buildThemeCookie(theme);
}

/** Who is signed in. Opens the account page, the theme and signing out. */
export function AccountMenu({ email }: { email: string }) {
  // The menu is drawn only after a click, so the server never needs this value.
  const [theme, setTheme] = useState<Theme>(() => (typeof document === "undefined" ? "system" : readTheme(document.documentElement.dataset.theme)));

  return (
    <Menu
      trigger={
        <button
          type="button"
          aria-label={`Account menu, ${email}`}
          className="flex min-h-(--control) max-w-full items-center gap-2 rounded-lg p-2 text-left text-small text-soft transition-colors hover:bg-hover hover:text-ink data-[state=open]:bg-press max-frame:min-w-11 max-frame:justify-center"
        >
          <span
            aria-hidden="true"
            className="grid size-6 flex-none place-items-center rounded-full bg-selected text-small font-semibold text-accent uppercase"
          >
            {email.slice(0, 1)}
          </span>
          <span className="min-w-0 flex-1 truncate max-frame:hidden">{email}</span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 flex-none max-frame:hidden" />
        </button>
      }
    >
      <p className="truncate px-2 pt-2 pb-1 text-small text-soft">{email}</p>
      <MenuItem asChild>
        <Link href="/account">
          <UserRound aria-hidden="true" /> Account
        </Link>
      </MenuItem>
      <div className="p-1">
        <MenuChoice
          label="Theme"
          value={theme}
          options={THEME_OPTIONS}
          onChange={(value) => {
            const next = readTheme(value);
            setTheme(next);
            applyTheme(next);
          }}
        />
      </div>
      <MenuLine />
      <MenuItem onSelect={() => startTransition(signOutAction)}>
        <LogOut aria-hidden="true" /> Sign out
      </MenuItem>
    </Menu>
  );
}
