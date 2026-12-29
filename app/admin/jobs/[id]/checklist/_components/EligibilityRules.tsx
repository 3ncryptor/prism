"use client";

import { ApplicantCount } from "@/app/admin/jobs/[id]/checklist/_components/ApplicantCount";
import { findRule, withoutRule, withRule } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { ChoiceRule } from "@/app/admin/jobs/[id]/checklist/_components/ChoiceRule";
import { NumberRule } from "@/app/admin/jobs/[id]/checklist/_components/NumberRule";
import { ShutOutTable } from "@/app/admin/jobs/[id]/checklist/_components/ShutOutTable";
import { usePreview } from "@/app/admin/jobs/[id]/checklist/_components/usePreview";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import { MAX_EXPERIENCE_MONTHS } from "@/lib/config/checklistLimits";
import { BRANCHES } from "@/lib/config/branches";
import type { Rule, RuleType } from "@/lib/schemas/checklist";
import styles from "./EligibilityRules.module.css";

interface EligibilityRulesProps {
  jobId: string;
  rules: Rule[];
  isLocked: boolean;
  onChange: (rules: Rule[]) => void;
}

const unique = <T,>(values: T[]): T[] => [...new Set(values)];

/** Who the rules let in, counted again after each change, and the rules themselves. */
export function EligibilityRules({ jobId, rules, isLocked, onChange }: EligibilityRulesProps) {
  const { preview, isOld, error, retry } = usePreview(jobId, rules);
  const [cgpa, branch, batch, months] = [
    findRule(rules, "MIN_CGPA"), findRule(rules, "BRANCH"), findRule(rules, "BATCH"), findRule(rules, "MIN_EXPERIENCE_MONTHS"),
  ];
  const years = unique([...(preview?.batches ?? []).map(({ value }) => value), ...(batch?.anyOf ?? [])]).toSorted();
  // Numbers for older rules would point the officer the wrong way, and a locked list can't use them.
  const adds = isLocked || isOld || !preview ? { cgpa: [], branches: [], batches: [] } : preview;

  /** A new rule shuts students out, except experience, which Prism never knows. */
  const blockingOf = (type: RuleType) => rules.find((rule) => rule.type === type)?.blocking ?? type !== "MIN_EXPERIENCE_MONTHS";
  const setNumber = (type: "MIN_CGPA" | "MIN_EXPERIENCE_MONTHS", value: number | null) =>
    onChange(value === null ? withoutRule(rules, type) : withRule(rules, { type, value, blocking: blockingOf(type) }));
  const setBlocking = (rule: Rule | undefined) => rule && ((blocking: boolean) => onChange(withRule(rules, { ...rule, blocking })));

  return (
    <section aria-labelledby="who-can-apply">
      <h2 id="who-can-apply">Who can apply</h2>
      {error && (
        <>
          <Message tone="bad">{error}</Message>
          <FormActions>
            <Button onClick={retry}>Count again</Button>
          </FormActions>
        </>
      )}
      {preview ? <ApplicantCount preview={preview} isOld={isOld} /> : !error && <p className="muted">Counting students…</p>}

      <fieldset disabled={isLocked} className={styles.rules}>
        <legend className="visually-hidden">Rules</legend>
        <NumberRule
          label="CGPA at least"
          value={cgpa?.value ?? null}
          max={10}
          slideFrom={5}
          step={0.1}
          adds={adds.cgpa}
          blocking={cgpa?.blocking}
          onBlocking={setBlocking(cgpa)}
          onChange={(value) => setNumber("MIN_CGPA", value)}
        />
        <ChoiceRule
          label="Branch"
          any="Any branch can apply."
          choices={unique([...Object.keys(BRANCHES), ...(branch?.anyOf ?? [])])}
          chosen={branch?.anyOf ?? []}
          adds={adds.branches}
          blocking={branch?.blocking}
          onBlocking={setBlocking(branch)}
          onChange={(anyOf) =>
            onChange(anyOf.length === 0 ? withoutRule(rules, "BRANCH") : withRule(rules, { type: "BRANCH", anyOf, blocking: blockingOf("BRANCH") }))
          }
        />
        {years.length > 0 && (
          <ChoiceRule
            label="Graduating"
            any="Any year can apply."
            choices={years}
            chosen={batch?.anyOf ?? []}
            adds={adds.batches}
            blocking={batch?.blocking}
            onBlocking={setBlocking(batch)}
            onChange={(anyOf) =>
              onChange(anyOf.length === 0 ? withoutRule(rules, "BATCH") : withRule(rules, { type: "BATCH", anyOf, blocking: blockingOf("BATCH") }))
            }
          />
        )}
        <NumberRule
          label="Months of experience, at least"
          hint={months && "Students don't give Prism this fact, so it is unknown for everyone."}
          value={months?.value ?? null}
          min={1}
          max={MAX_EXPERIENCE_MONTHS}
          step={1}
          blocking={months?.blocking}
          onBlocking={setBlocking(months)}
          onChange={(value) => setNumber("MIN_EXPERIENCE_MONTHS", value)}
        />
      </fieldset>
      {preview && preview.excluded > 0 && <ShutOutTable preview={preview} rules={rules} />}
    </section>
  );
}
