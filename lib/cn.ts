import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The sizes and shadows of app/globals.css. Otherwise `text-small` would be taken for a colour and dropped beside `text-soft`.
const merge = extendTailwindMerge({
  extend: { theme: { text: ["small", "body", "medium", "large", "figure", "display"], shadow: ["low", "float"] } },
});

/** Joins class names. When two set the same thing, the last one wins, so a caller can adjust a component. */
export function cn(...classes: ClassValue[]): string {
  return merge(clsx(classes));
}
