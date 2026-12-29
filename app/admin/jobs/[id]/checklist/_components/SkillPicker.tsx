"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import type { SkillName } from "@/lib/skills";

interface SkillPickerProps {
  label: string;
  hint: string;
  /** The skills that can be chosen. */
  skills: SkillName[];
  chosen: string[];
  /** Shows only what was chosen. */
  isLocked: boolean;
  onChange: (names: string[]) => void;
}

/** Only skills Prism knows can be added, because it could never find another one in a resume. */
export function SkillPicker({ label, hint, skills, chosen, isLocked, onChange }: SkillPickerProps) {
  const listId = useId();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  const labelOf = (name: string) => skills.find((skill) => skill.name === name)?.label ?? name;

  function add() {
    const wanted = typed.trim().toLowerCase();
    if (!wanted) return;
    const skill = skills.find(({ name, label: shown }) => name.toLowerCase() === wanted || shown.toLowerCase() === wanted);
    if (!skill) return setError(`Prism has no skill called "${typed.trim()}". Choose one from the list.`);
    if (!chosen.includes(skill.name)) onChange([...chosen, skill.name]);
    setTyped("");
    setError(undefined);
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    add();
  }

  if (isLocked) {
    return (
      <p className="mt-4">
        <span className="text-soft">{label}:</span> {chosen.map(labelOf).join(", ") || "none"}
      </p>
    );
  }

  return (
    <>
      <Field label={label} hint={hint} error={error}>
        {(control) => (
          <div className="flex gap-2">
            <input
              {...control}
              list={listId}
              value={typed}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={handleKey}
            />
            <Button onClick={add} aria-label={`Add to ${label}`}>
              Add
            </Button>
          </div>
        )}
      </Field>
      <datalist id={listId}>
        {skills
          .filter(({ name }) => !chosen.includes(name))
          .map(({ name, label: shown }) => (
            <option key={name} value={shown} />
          ))}
      </datalist>
      {chosen.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={`Chosen: ${label}`}>
          {chosen.map((name) => (
            <li key={name} className="flex items-center rounded-lg border border-line-strong pl-2">
              {labelOf(name)}
              <button
                type="button"
                className="size-8 text-soft hover:text-ink"
                aria-label={`Remove ${labelOf(name)}`}
                onClick={() => onChange(chosen.filter((other) => other !== name))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
