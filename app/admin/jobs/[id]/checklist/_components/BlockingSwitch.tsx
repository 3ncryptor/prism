import { Checkbox } from "@/components/ui/Checkbox";

interface BlockingSwitchProps {
  label: string;
  /** Undefined while there is no such rule. */
  blocking?: boolean;
  onBlocking?: (blocking: boolean) => void;
}

/** Whether a rule shuts students out, or is only noted beside their result. */
export function BlockingSwitch({ label, blocking, onBlocking }: BlockingSwitchProps) {
  if (blocking === undefined || !onBlocking) return null;
  return (
    <Checkbox
      label="Shuts students out"
      aria-label={`Shuts students out: ${label}`}
      hint={blocking ? undefined : "Off: students can apply, and the placement team sees that they don't meet it."}
      checked={blocking}
      onChange={(event) => onBlocking(event.target.checked)}
    />
  );
}
