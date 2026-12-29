"use client";

import { useEffect, useRef, useState } from "react";
import {
  changeItem,
  isCoreFull,
  itemsAt,
  levelOf,
  LEVELS,
  moveItem,
  newItem,
  setLevel,
  type Level,
} from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { ItemEditor } from "@/app/admin/jobs/[id]/checklist/_components/ItemEditor";
import { ItemRow } from "@/app/admin/jobs/[id]/checklist/_components/ItemRow";
import { Button } from "@/components/ui/Button";
import { MAX_CORE, MAX_ITEMS } from "@/lib/config/checklistLimits";
import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { SkillName } from "@/lib/skills";

const GROUPS: Record<Level, { title: string; hint?: string }> = {
  CORE: { title: "Core", hint: "the job can't be done without these" },
  MUST: { title: "Also needed" },
  NICE: { title: "Good to have" },
};

interface ChecklistItemsProps {
  items: ChecklistItem[];
  skills: SkillName[];
  isLocked: boolean;
  onChange: (items: ChecklistItem[]) => void;
}

export function ChecklistItems({ items, skills, isLocked, onChange }: ChecklistItemsProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const section = useRef<HTMLElement>(null);
  /** Moving a row takes the focus away from its buttons, so it is put back after the list is drawn again. */
  const focusNext = useRef<string | null>(null);

  useEffect(() => {
    if (!focusNext.current) return;
    section.current?.querySelector<HTMLElement>(focusNext.current)?.focus();
    focusNext.current = null;
  }, [items]);

  function move(item: ChecklistItem, step: -1 | 1) {
    const next = moveItem(items, item.id, step);
    const group = itemsAt(next, levelOf(item));
    const row = `[data-item="${item.id}"]`;
    // At the end of its group the pressed arrow is turned off, so the other one gets the focus.
    const [pressed, other] = step === -1 ? ["up", "down"] : ["down", "up"];
    const place = group.findIndex(({ id }) => id === item.id);
    const isAtEnd = place === (step === -1 ? 0 : group.length - 1);
    focusNext.current = `${row} [data-move="${isAtEnd ? other : pressed}"]`;
    setSaid(`${item.text} is now ${place + 1} of ${group.length} in ${GROUPS[levelOf(item)].title}.`);
    onChange(next);
  }

  function changeLevel(item: ChecklistItem, level: Level) {
    focusNext.current = `[data-item="${item.id}"] select`;
    setSaid(`${item.text} moved to ${GROUPS[level].title}.`);
    onChange(setLevel(items, item.id, level));
  }

  function add() {
    const item = newItem(crypto.randomUUID());
    focusNext.current = `[data-item="${item.id}"] input`;
    setOpenId(item.id);
    onChange([...items, item]);
  }

  function remove(item: ChecklistItem) {
    focusNext.current = "[data-add]";
    setSaid(`${item.text || "The requirement"} was removed.`);
    onChange(items.filter(({ id }) => id !== item.id));
  }

  function close(item: ChecklistItem) {
    setOpenId(null);
    if (!item.text.trim()) return remove(item);
    section.current?.querySelector<HTMLElement>(`[data-item="${item.id}"] button`)?.focus();
  }

  return (
    <section ref={section} aria-labelledby="requirements">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="requirements">
          Requirements <span className="font-normal text-soft">{items.length}</span>
        </h2>
        {!isLocked && <p className="text-soft text-small">Use the arrows to reorder. Up to {MAX_CORE} can be core</p>}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
      {items.length === 0 && <p className="mt-4 text-soft">No requirements yet. Add what the job can&apos;t be done without first.</p>}
      {LEVELS.map((level) => {
        const group = itemsAt(items, level);
        if (group.length === 0) return null;
        const { title, hint } = GROUPS[level];
        return (
          <div key={level} className="mt-6">
            <h3 className="mb-1">
              {title} {hint && <span className="text-small font-normal text-soft">{hint}</span>}
            </h3>
            <ul>
              {group.map((item, index) => (
                <li key={item.id} data-item={item.id}>
                  <ItemRow
                    item={item}
                    isOpen={item.id === openId}
                    isFirst={index === 0}
                    isLast={index === group.length - 1}
                    canBeCore={level === "CORE" || !isCoreFull(items)}
                    isLocked={isLocked}
                    onToggle={() => (item.id === openId ? close(item) : setOpenId(item.id))}
                    onMove={(step) => move(item, step)}
                    onLevel={(next) => changeLevel(item, next)}
                  />
                  {item.id === openId && (
                    <ItemEditor
                      item={item}
                      skills={skills}
                      isLocked={isLocked}
                      onChange={(change) => onChange(changeItem(items, item.id, change))}
                      onRemove={() => remove(item)}
                      onClose={() => close(item)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {!isLocked && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button data-add onClick={add} disabled={items.length >= MAX_ITEMS}>
            Add requirement
          </Button>
          {items.length >= MAX_ITEMS && <p className="text-soft text-small">A job holds at most {MAX_ITEMS} requirements.</p>}
        </div>
      )}
    </section>
  );
}
