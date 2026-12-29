"use client";

import type { ComponentProps, ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import { cn } from "@/lib/cn";

const ITEM =
  "flex min-h-8 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-ink no-underline outline-none select-none " +
  "data-highlighted:bg-press data-highlighted:no-underline max-sm:min-h-11 [&_svg]:size-4 [&_svg]:flex-none [&_svg]:text-soft";

interface MenuProps extends Pick<ComponentProps<typeof DropdownMenu.Content>, "side" | "align"> {
  /** The button that opens it. It must accept a ref. */
  trigger: ReactNode;
  children: ReactNode;
}

/** A short list of actions that grows out of its button. Arrow keys, typing a letter and Escape work. */
export function Menu({ trigger, side = "bottom", align = "end", children }: MenuProps) {
  return (
    // Not modal: the page behind can still be scrolled, and a click there closes the menu.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-52 overflow-y-auto origin-(--radix-dropdown-menu-content-transform-origin) animate-pop rounded-xl bg-float p-1 shadow-float"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function MenuItem({ className, ...props }: ComponentProps<typeof DropdownMenu.Item>) {
  return <DropdownMenu.Item className={cn(ITEM, className)} {...props} />;
}

interface MenuChoiceProps {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

/** One of a few values, such as the theme. The menu stays open, so the change can be seen and changed back. */
export function MenuChoice({ label, value, options, onChange }: MenuChoiceProps) {
  return (
    <DropdownMenu.RadioGroup value={value} onValueChange={onChange} aria-label={label} className="flex gap-0.5 rounded-lg bg-sunk p-0.5">
      {options.map((option) => (
        <DropdownMenu.RadioItem
          key={option.value}
          value={option.value}
          onSelect={(event) => event.preventDefault()}
          className={
            "flex-1 cursor-pointer rounded-md px-2 py-1 text-center text-small text-soft outline-none " +
            "data-highlighted:text-ink data-[state=checked]:bg-float data-[state=checked]:font-medium data-[state=checked]:text-ink " +
            "data-[state=checked]:shadow-low max-sm:py-2"
          }
        >
          {option.label}
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
}

export function MenuLine() {
  return <DropdownMenu.Separator className="mx-2 my-1 h-px bg-line" />;
}
