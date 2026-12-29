"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SkillPicker } from "@/app/admin/jobs/[id]/checklist/_components/SkillPicker";
import { errorFor } from "@/app/admin/settings/_components/skillFields";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { Toggle, ToggleGroup } from "@/components/ui/Toggle";
import { BRANCHES, type Branch } from "@/lib/config/branches";
import type { ResumeRole } from "@/lib/config/resumeRoles";
import { callApi } from "@/lib/http/postJson";
import type { RoleCriteria } from "@/lib/schemas/roleCriteria";
import type { SkillName } from "@/lib/skills";

interface RoleCriteriaFormProps {
  role: ResumeRole;
  roleName: string;
  criteria: RoleCriteria;
  skills: SkillName[];
}

/** What a new job of this role starts from. Nothing here reaches a job that exists. */
export function RoleCriteriaForm({ role, roleName, criteria, skills }: RoleCriteriaFormProps) {
  const router = useRouter();
  const [mustHaves, setMustHaves] = useState(criteria.mustHaves);
  const [branches, setBranches] = useState(criteria.branches);
  const [cgpa, setCgpa] = useState(criteria.minCgpa?.toString() ?? "");
  const [state, setState] = useState<"IDLE" | "SAVING" | "SAVED">("IDLE");
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> }>();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    setState("SAVING");
    const minCgpa = cgpa.trim() === "" ? null : Number(cgpa);
    // NaN has no form in JSON and would arrive as "no cutoff".
    if (Number.isNaN(minCgpa)) {
      setState("IDLE");
      return setError({ message: "Check the values you entered.", fields: { minCgpa: "Enter a number, such as 7.5." } });
    }
    const result = await callApi("PUT", "/api/admin/role-criteria", { role, mustHaves, minCgpa, branches });
    setState(result.ok ? "SAVED" : "IDLE");
    if (!result.ok) return setError(result.error);
    router.refresh();
  }

  const toggle = (branch: Branch) => setBranches(branches.includes(branch) ? branches.filter((one) => one !== branch) : [...branches, branch]);
  const fieldError = error && ["mustHaves", "minCgpa", "branches"].find((name) => errorFor(name, error.fields));

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-120" onChange={() => setState("IDLE")}>
      {error && !fieldError && <Message tone="bad">{error.message}</Message>}
      <SkillPicker
        label="Usually must have"
        hint="At most three. If the JD names one of them, the JD decides how much it matters."
        skills={skills}
        chosen={mustHaves}
        isLocked={false}
        onChange={setMustHaves}
      />
      {errorFor("mustHaves", error?.fields) && <Message tone="bad">{errorFor("mustHaves", error?.fields)}</Message>}
      <Input
        label="CGPA at least"
        hint="Leave it empty for no cutoff. Each cutoff shuts students out before anyone reads their resume."
        inputMode="decimal"
        autoComplete="off"
        maxLength={5}
        placeholder="None"
        value={cgpa}
        error={errorFor("minCgpa", error?.fields)}
        onChange={(event) => setCgpa(event.target.value)}
      />
      <div className="mt-4">
        <p className="mb-1 font-medium">Branches</p>
        <ToggleGroup label="Branches">
          {(Object.keys(BRANCHES) as Branch[]).map((branch) => (
            <Toggle key={branch} isOn={branches.includes(branch)} onClick={() => toggle(branch)}>
              {branch}
            </Toggle>
          ))}
        </ToggleGroup>
        {branches.length === 0 && <p className="mt-1 text-small text-soft">Any branch can apply.</p>}
      </div>
      <FormActions>
        <Button type="submit" look="main" disabled={state === "SAVING"}>
          {state === "SAVING" ? "Saving…" : `Save for ${roleName}`}
        </Button>
      </FormActions>
      {state === "SAVED" && <Message tone="good">Saved. The next {roleName} job starts from these.</Message>}
    </form>
  );
}
