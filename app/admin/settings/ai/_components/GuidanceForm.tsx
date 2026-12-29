"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { TrialResult } from "@/app/admin/settings/ai/_components/TrialResult";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import { TextArea } from "@/components/ui/TextArea";
import { callApi } from "@/lib/http/postJson";
import { MAX_GUIDANCE, type AiTrial, type GuidanceInput } from "@/lib/schemas/aiGuidance";

interface GuidanceFormProps {
  task: GuidanceInput["task"];
  taskName: string;
  /** The guidance in use now. */
  text: string;
  nextVersion: number;
  /** False when the instructions changed after this guidance was tried. */
  isInUse: boolean;
}

/** Write, try on samples, then use. Only a text that passed can be used, and changing it needs a new try. */
export function GuidanceForm({ task, taskName, text: saved, nextVersion, isInUse }: GuidanceFormProps) {
  const router = useRouter();
  const [text, setText] = useState(saved);
  const [trial, setTrial] = useState<AiTrial>();
  const [work, setWork] = useState<"TRYING" | "SAVING">();
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> }>();
  const isSame = text.trim() === saved.trim() && isInUse;
  const isEmpty = text.trim() === "";

  function handleChange(next: string) {
    setText(next);
    setTrial(undefined);
    setError(undefined);
  }

  async function handleTry() {
    setError(undefined);
    setWork("TRYING");
    const result = await callApi<AiTrial>("POST", "/api/admin/ai-guidance/try", { task, text });
    setWork(undefined);
    if (!result.ok) return setError(result.error);
    setTrial(result.data);
  }

  async function handleUse() {
    setError(undefined);
    setWork("SAVING");
    const result = await callApi("POST", "/api/admin/ai-guidance", { task, text });
    setWork(undefined);
    if (!result.ok) return setError(result.error);
    setTrial(undefined);
    router.refresh();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void (isEmpty || trial?.passed ? handleUse() : handleTry());
  }

  const buttonWords = { TRYING: "Trying it on samples…", SAVING: "Saving…" };
  const nextStep = isEmpty && !isSame ? "Use no guidance" : trial?.passed ? `Use as version ${nextVersion}` : "Try it on samples";
  return (
    <form onSubmit={handleSubmit} noValidate>
      {!isInUse && (
        <Message tone="bad">The instructions changed after this guidance was tried, so it is left out for now. Try it again to use it.</Message>
      )}
      <TextArea
        label={`Your team's guidance for ${taskName}`}
        rows={4}
        maxLength={MAX_GUIDANCE}
        value={text}
        placeholder="Such as: use short, simple English."
        hint={`${text.length} of ${MAX_GUIDANCE} characters. Say what you prefer in wording. The rules below always win.`}
        error={error?.fields?.text}
        disabled={work !== undefined}
        onChange={(event) => handleChange(event.target.value)}
      />
      {error && !error.fields?.text && <Message tone="bad">{error.message}</Message>}
      <div aria-live="polite">
        {work === "TRYING" && <p className="mt-4 text-soft">Prism asks the AI about three made-up samples. This can take up to a minute.</p>}
        {trial && <TrialResult trial={trial} />}
      </div>
      <FormActions>
        <Button type="submit" look="main" disabled={work !== undefined || isSame}>
          {work ? buttonWords[work] : nextStep}
        </Button>
        {!isSame && !work && (
          <Button look="quiet" onClick={() => handleChange(saved)}>
            Discard
          </Button>
        )}
      </FormActions>
    </form>
  );
}
