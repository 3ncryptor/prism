import type { ComponentProps } from "react";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const button = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap no-underline " +
    "transition-[transform,background-color,box-shadow] duration-150 ease-out hover:no-underline " +
    "disabled:cursor-not-allowed disabled:text-soft disabled:shadow-none [&_svg]:size-4 [&_svg]:flex-none",
  {
    variants: {
      /** `main` is the one filled button a screen may have. `quiet` has no edge until the pointer is on it. `text` looks like a link. */
      look: {
        main: "min-h-(--control) bg-solid px-3 text-on-solid enabled:hover:opacity-88 active:scale-[0.97] disabled:bg-press [a&]:hover:opacity-88",
        plain: "min-h-(--control) bg-float px-3 text-ink shadow-low hover:bg-hover active:scale-[0.97] disabled:bg-sunk",
        quiet: "min-h-(--control) px-2.5 text-soft hover:bg-hover hover:text-ink active:scale-[0.97]",
        text: "text-accent hover:underline hover:underline-offset-3",
      },
      /** Fills the width of its column. */
      wide: { true: "mt-5 min-h-[max(var(--control),40px)] w-full" },
    },
    defaultVariants: { look: "plain" },
  },
);

type Look = VariantProps<typeof button>;

export function Button({ look, wide, className, type = "button", ...props }: ComponentProps<"button"> & Look) {
  return <button type={type} className={cn(button({ look, wide }), className)} {...props} />;
}

/** Saves a file. A plain link, because the app's own links would fetch the file before anyone asks for it. */
export function DownloadLink({ look, wide, className, ...props }: ComponentProps<"a"> & Look) {
  return <a download className={cn(button({ look, wide }), className)} {...props} />;
}

/** Goes to another page. Use `Button` for anything that changes something. */
export function ButtonLink({ look, wide, className, ...props }: ComponentProps<typeof Link> & Look) {
  return <Link className={cn(button({ look, wide }), className)} {...props} />;
}
