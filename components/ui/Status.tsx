import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/cn";

type Tone = "good" | "warning" | "bad" | "quiet";

/** The words stay in the ink colour. Only the icon has the colour. */
const LOOK = "inline-flex items-baseline gap-1 [&_svg]:size-3 [&_svg]:flex-none [&_svg]:translate-y-px";
const TONES: Record<Tone, string> = {
  good: "[&_svg]:text-good",
  warning: "[&_svg]:text-warning",
  bad: "[&_svg]:text-bad",
  quiet: "[&_svg]:text-soft",
};

const USUAL_ICON: Record<Tone, IconName> = { good: "tick", warning: "half", bad: "cross", quiet: "empty" };

interface StatusProps {
  tone: Tone;
  icon?: IconName;
  children: ReactNode;
}

/** An icon and a word together, so the meaning never depends on colour. */
export function Status({ tone, icon = USUAL_ICON[tone], children }: StatusProps) {
  return (
    <span className={cn(LOOK, TONES[tone])}>
      <Icon name={icon} />
      <span>{children}</span>
    </span>
  );
}

interface MessageProps {
  id?: string;
  tone: "good" | "bad";
  children: ReactNode;
}

/** The answer to something the person just did. Screen readers read it out when it appears. */
export function Message({ id, tone, children }: MessageProps) {
  return (
    <div id={id} role={tone === "bad" ? "alert" : "status"} className={cn(LOOK, TONES[tone], "mt-4 flex gap-2 rounded-lg bg-sunk px-4 py-2")}>
      <Icon name={tone === "bad" ? "warning" : "tick"} />
      <div>{children}</div>
    </div>
  );
}
