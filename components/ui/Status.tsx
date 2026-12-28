import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import styles from "./Status.module.css";

type Tone = "good" | "warning" | "bad" | "quiet";

const USUAL_ICON: Record<Tone, IconName> = { good: "tick", warning: "half", bad: "cross", quiet: "empty" };

interface StatusProps {
  tone: Tone;
  icon?: IconName;
  children: ReactNode;
}

/** An icon and a word together, so the meaning never depends on colour. */
export function Status({ tone, icon = USUAL_ICON[tone], children }: StatusProps) {
  return (
    <span className={`${styles.status} ${styles[tone]}`}>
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
    <div id={id} role={tone === "bad" ? "alert" : "status"} className={`${styles.status} ${styles[tone]} ${styles.message}`}>
      <Icon name={tone === "bad" ? "warning" : "tick"} />
      <div>{children}</div>
    </div>
  );
}
