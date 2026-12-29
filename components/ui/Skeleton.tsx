import { cn } from "@/lib/cn";

/** A quiet shape where something is about to appear. The text that says so must stand beside it. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-shine rounded-md bg-linear-100 from-press from-40% via-hover via-50% to-press to-60% bg-size-[220%_100%]", className)}
    />
  );
}
