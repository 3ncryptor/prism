"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Select } from "@/components/ui/Select";
import { Message } from "@/components/ui/Status";
import { TextArea } from "@/components/ui/TextArea";
import { callApi } from "@/lib/http/postJson";

interface ReportFormProps {
  id: string;
  entries: { itemKey: string; title: string }[];
}

export function ReportForm({ id, entries }: ReportFormProps) {
  const [step, setStep] = useState<"closed" | "open" | "sending" | "sent">("closed");
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStep("sending");
    const result = await callApi("POST", `/api/resumes/${id}/report`, {
      itemKey: form.get("itemKey") || null,
      message: form.get("message"),
    });
    setError(result.ok ? undefined : (result.error.fields?.message ?? result.error.message));
    setStep(result.ok ? "sent" : "open");
  }

  if (step === "sent") return <Message tone="good">Thanks. Your placement team will see this.</Message>;
  if (step === "closed") {
    return (
      <p className="mt-10">
        Read wrongly?{" "}
        <Button look="text" onClick={() => setStep("open")}>
          Report it
        </Button>
      </p>
    );
  }

  return (
    <section className="mt-10">
      <h2>What did Prism get wrong?</h2>
      <form onSubmit={handleSubmit}>
        <Select label="Which part" name="itemKey" defaultValue="">
          <option value="">Something is missing</option>
          {entries.map(({ itemKey, title }) => (
            <option key={itemKey} value={itemKey}>
              {title}
            </option>
          ))}
        </Select>
        <TextArea label="What it should say" name="message" required maxLength={1000} error={error} />
        <FormActions>
          <Button type="submit" disabled={step === "sending"}>
            {step === "sending" ? "Sending…" : "Send report"}
          </Button>
          <Button look="text" onClick={() => setStep("closed")}>
            Cancel
          </Button>
        </FormActions>
      </form>
    </section>
  );
}
