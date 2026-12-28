import type { ComponentProps } from "react";
import styles from "./Toggle.module.css";

interface ToggleProps extends Omit<ComponentProps<"button">, "type" | "aria-pressed"> {
  isOn: boolean;
}

/** A button that stays pressed: a filter, or one choice of several. */
export function Toggle({ isOn, ...props }: ToggleProps) {
  return <button type="button" aria-pressed={isOn} className={styles.toggle} {...props} />;
}

/** Toggles that belong together. The label is only read out. */
export function ToggleGroup({ label, children }: { label: string; children: ComponentProps<"div">["children"] }) {
  return (
    <div role="group" aria-label={label} className={styles.group}>
      {children}
    </div>
  );
}
