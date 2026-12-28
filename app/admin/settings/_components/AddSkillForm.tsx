"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SkillPicker } from "@/app/admin/jobs/[id]/checklist/_components/SkillPicker";
import { errorFor, readAliases } from "@/app/admin/settings/_components/skillFields";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { ErrorCode } from "@/lib/http/result";
import type { SkillName } from "@/lib/skills";
import styles from "./SkillForm.module.css";

export function AddSkillForm({ skills }: { skills: SkillName[] }) {
  const router = useRouter();
  const [implies, setImplies] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<{ code: ErrorCode; message: string; fields?: Record<string, string> }>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setIsSaving(true);
    const typed = new FormData(event.currentTarget);
    const aliases = readAliases(String(typed.get("aliases")));
    const result = await callApi("POST", "/api/admin/skills", { label: typed.get("label"), aliases, implies });
    if (result.ok) {
      router.push("/admin/settings");
      return router.refresh();
    }
    setError(result.error);
    setIsSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      <h2>Add a skill</h2>
      {error && !error.fields && <Message tone="bad">{error.message}</Message>}
      <Input label="Skill" name="label" maxLength={40} autoComplete="off" autoFocus error={errorFor("label", error?.fields)} />
      <Input
        label="Also written as"
        name="aliases"
        hint="Separate with commas, such as k8s, kube. Leave out everyday words, because Prism finds them in every resume."
        autoComplete="off"
        error={errorFor("aliases", error?.fields)}
      />
      <SkillPicker
        label="Implies"
        hint="Skills that using this one also proves, such as React for Next.js"
        skills={skills}
        chosen={implies}
        isLocked={false}
        onChange={setImplies}
      />
      {errorFor("implies", error?.fields) && <Message tone="bad">{errorFor("implies", error?.fields)}</Message>}
      <p className="muted small">It counts from the next matching run, also for resumes that were read before.</p>
      <FormActions>
        <Button type="submit" look="main" disabled={isSaving}>
          {isSaving ? "Adding…" : "Add skill"}
        </Button>
        <ButtonLink look="text" href="/admin/settings">
          Cancel
        </ButtonLink>
      </FormActions>
    </form>
  );
}
