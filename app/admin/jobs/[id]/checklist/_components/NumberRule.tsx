"use client";

import { useState } from "react";
import { BlockingSwitch } from "@/app/admin/jobs/[id]/checklist/_components/BlockingSwitch";
import { RuleRow } from "@/app/admin/jobs/[id]/checklist/_components/RuleRow";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Input } from "@/components/ui/Input";

interface NumberRuleProps {
  label: string;
  hint?: string;
  /** Null when there is no such rule. */
  value: number | null;
  min?: number;
  max: number;
  /** 1 for whole numbers. */
  step: number;
  /** How many more students lower numbers would let in. */
  adds?: { value: number; adds: number }[];
  /** Adds a slider from here to the largest number. */
  slideFrom?: number;
  blocking?: boolean;
  onBlocking?: (blocking: boolean) => void;
  onChange: (value: number | null) => void;
}

/** The number stands beside its name, not under it. */
const NUMBER =
  "*:mt-0 *:grid *:grid-cols-[1fr_80px] *:items-center [&_input]:text-right [&_input]:tabular-nums [&_p]:col-span-full [&>div>:first-child]:mb-0";

const DECIMALS = 2;
const format = (value: number | null, step: number) => (value === null ? "" : step < 1 && Number.isInteger(value) ? value.toFixed(1) : String(value));

/** A number a student's fact must reach. An empty field means there is no such rule. */
export function NumberRule({ label, hint, value, min = 0, max, step, adds = [], slideFrom, blocking, onBlocking, onChange }: NumberRuleProps) {
  /** What is in the field while someone types, such as "7.". Null when they are done. */
  const [typed, setTyped] = useState<string | null>(null);
  const [isWrong, setIsWrong] = useState(false);

  function handleChange(text: string) {
    setTyped(text);
    const number = Number(text);
    const isWhole = step < 1 || Number.isInteger(number);
    const isGood = text.trim() === "" || (number >= min && number <= max && isWhole);
    setIsWrong(!isGood);
    if (isGood) onChange(text.trim() === "" ? null : Number(number.toFixed(DECIMALS)));
  }

  function choose(next: number) {
    setTyped(null);
    setIsWrong(false);
    onChange(next);
  }

  const kept = value === null ? "No rule is set." : `The rule is still ${format(value, step)}.`;
  return (
    <RuleRow>
      <div className={NUMBER}>
        <Input
          label={label}
          hint={hint}
          inputMode={step < 1 ? "decimal" : "numeric"}
          autoComplete="off"
          maxLength={5}
          placeholder="None"
          value={typed ?? format(value, step)}
          error={isWrong ? `Use a ${step < 1 ? "number" : "whole number"} from ${min} to ${max}. ${kept}` : undefined}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={() => !isWrong && setTyped(null)}
        />
      </div>
      {slideFrom !== undefined && (
        <Slider
          aria-label={`${label}, slider`}
          aria-valuetext={value === null ? "No rule" : format(value, step)}
          min={slideFrom}
          max={max}
          step={step}
          value={Math.max(value ?? slideFrom, slideFrom)}
          onChange={choose}
        />
      )}
      {adds.length > 0 && (
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          {adds.map((option) => (
            <li key={option.value}>
              <Button look="text" onClick={() => choose(option.value)}>
                {format(option.value, step)}
              </Button>{" "}
              <span className="text-soft text-small">adds {option.adds}</span>
            </li>
          ))}
        </ul>
      )}
      <BlockingSwitch label={label} blocking={blocking} onBlocking={onBlocking} />
    </RuleRow>
  );
}
