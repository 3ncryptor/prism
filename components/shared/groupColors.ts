import type { Group } from "@/lib/schemas/run";

/** The strongest groups are darkest. Amber waits for a person. */
export const GROUP_COLORS: Record<Group, string> = {
  STRONG: "var(--data-1)",
  GOOD: "var(--data-2)",
  PARTIAL: "var(--data-3)",
  FEW: "var(--data-4)",
  NEEDS_LOOK: "var(--data-wait)",
  NOT_ELIGIBLE: "var(--data-none)",
};
