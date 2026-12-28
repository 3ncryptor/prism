import { BlockingSwitch } from "@/app/admin/jobs/[id]/checklist/_components/BlockingSwitch";
import { Toggle, ToggleGroup } from "@/components/ui/Toggle";
import styles from "./Rule.module.css";

interface ChoiceRuleProps<T extends string | number> {
  label: string;
  /** Said when nothing is chosen, which means there is no such rule. */
  any: string;
  choices: T[];
  chosen: T[];
  /** How many more students each choice would let in. */
  adds: { value: T; adds: number }[];
  blocking?: boolean;
  onBlocking?: (blocking: boolean) => void;
  onChange: (chosen: T[]) => void;
}

const MAX_SHOWN = 3;

/** A fact that must be one of several values. */
export function ChoiceRule<T extends string | number>({ label, any, choices, chosen, adds, blocking, onBlocking, onChange }: ChoiceRuleProps<T>) {
  const useful = adds
    .filter((option) => option.adds > 0 && !chosen.includes(option.value))
    .toSorted((a, b) => b.adds - a.adds)
    .slice(0, MAX_SHOWN)
    .map((option, index) => `${index === 0 ? "Adding " : ""}${option.value} adds ${option.adds}`);

  return (
    <div className={styles.rule}>
      <p className={styles.label}>{label}</p>
      <ToggleGroup label={label}>
        {choices.map((choice) => {
          const isOn = chosen.includes(choice);
          return (
            <Toggle key={choice} isOn={isOn} onClick={() => onChange(isOn ? chosen.filter((other) => other !== choice) : [...chosen, choice])}>
              {choice}
            </Toggle>
          );
        })}
      </ToggleGroup>
      {chosen.length === 0 && <p className="muted small">{any}</p>}
      {chosen.length > 0 && useful.length > 0 && <p className="muted small">{useful.join(", ")}.</p>}
      <BlockingSwitch label={label} blocking={blocking} onBlocking={onBlocking} />
    </div>
  );
}
