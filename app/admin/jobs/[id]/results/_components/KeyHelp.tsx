import { Button } from "@/components/ui/Button";
import styles from "./KeyHelp.module.css";

const KEYS = [["J K", "move"], ["Enter", "open"], ["S", "shortlist"], ["C", "compare ticked"], ["/", "search"]] as const;

/** The shortcuts of the list. Hidden on phones, which have no keyboard. */
export function KeyHelp({ isOn, onChange }: { isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <p className={`muted small ${styles.keys}`}>
      {isOn &&
        KEYS.map(([keys, action]) => (
          <span key={action}>
            {keys.split(" ").map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}{" "}
            {action}
          </span>
        ))}
      <Button look="text" onClick={() => onChange(!isOn)}>
        {isOn ? "Turn off these keys" : "Turn on keyboard shortcuts"}
      </Button>
    </p>
  );
}
