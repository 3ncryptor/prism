import { levelOf, LEVELS, type Level } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import type { ChecklistItem } from "@/lib/schemas/checklist";
import styles from "./ItemRow.module.css";

const LEVEL_NAMES: Record<Level, string> = { CORE: "Core", MUST: "Must", NICE: "Nice" };

interface ItemRowProps {
  item: ChecklistItem;
  isOpen: boolean;
  isFirst: boolean;
  isLast: boolean;
  canBeCore: boolean;
  isLocked: boolean;
  onToggle: () => void;
  onMove: (step: -1 | 1) => void;
  onLevel: (level: Level) => void;
}

/** One requirement. Pressing its text opens the rest of it below. */
export function ItemRow({ item, isOpen, isFirst, isLast, canBeCore, isLocked, onToggle, onMove, onLevel }: ItemRowProps) {
  const name = item.text || "New requirement";

  return (
    <div className={isOpen ? `${styles.row} ${styles.open}` : styles.row}>
      <button type="button" aria-expanded={isOpen} onClick={onToggle} className={styles.text}>
        {name} {item.anyOf && <span className={styles.any}>any one of</span>}
      </button>
      {!isLocked && (
        <>
          <button type="button" data-move="up" aria-label={`Move up: ${name}`} disabled={isFirst} onClick={() => onMove(-1)} className={styles.arrow}>
            ↑
          </button>
          <button type="button" data-move="down" aria-label={`Move down: ${name}`} disabled={isLast} onClick={() => onMove(1)} className={styles.arrow}>
            ↓
          </button>
          <select aria-label={`How much it matters: ${name}`} value={levelOf(item)} onChange={(event) => onLevel(event.target.value as Level)}>
            {LEVELS.map((level) => (
              <option key={level} value={level} disabled={level === "CORE" && !canBeCore}>
                {LEVEL_NAMES[level]}
              </option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}
