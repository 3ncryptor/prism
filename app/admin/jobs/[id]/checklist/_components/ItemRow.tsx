import { levelOf, LEVELS, type Level } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { cn } from "@/lib/cn";
import type { ChecklistItem } from "@/lib/schemas/checklist";

const LEVEL_NAMES: Record<Level, string> = { CORE: "Core", MUST: "Must", NICE: "Nice" };

const ARROW = "min-h-(--control) w-6 flex-none text-medium text-soft enabled:hover:text-ink disabled:cursor-default disabled:text-line max-sm:w-8";
const LEVEL = "ml-2 min-h-(--control) w-20 flex-none rounded-lg border border-line-strong bg-float px-2 py-1 max-sm:ml-1";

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
    <div className={cn("flex items-center gap-1 border-b border-line px-2 py-1", isOpen && "bg-selected")}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="min-h-(--control) min-w-0 flex-1 text-left [overflow-wrap:anywhere] underline-offset-3 hover:underline hover:decoration-line-strong"
      >
        {name} {item.anyOf && <span className="text-small whitespace-nowrap text-soft">any one of</span>}
      </button>
      {!isLocked && (
        <>
          <button type="button" data-move="up" aria-label={`Move up: ${name}`} disabled={isFirst} onClick={() => onMove(-1)} className={ARROW}>
            ↑
          </button>
          <button type="button" data-move="down" aria-label={`Move down: ${name}`} disabled={isLast} onClick={() => onMove(1)} className={ARROW}>
            ↓
          </button>
          <select
            className={LEVEL}
            aria-label={`How much it matters: ${name}`}
            value={levelOf(item)}
            onChange={(event) => onLevel(event.target.value as Level)}
          >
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
