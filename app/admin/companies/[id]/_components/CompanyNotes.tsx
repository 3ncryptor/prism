"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import { TextArea } from "@/components/ui/TextArea";
import { callApi } from "@/lib/http/postJson";
import styles from "./CompanyNotes.module.css";

/** What officers want to remember about a company. Only officers see it, and AI never does. */
export function CompanyNotes({ companyId, notes }: { companyId: string; notes: string }) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    const result = await callApi("PATCH", `/api/admin/companies/${companyId}`, Object.fromEntries(new FormData(event.currentTarget)));
    setIsSaving(false);
    setError(result.ok ? undefined : (result.error.fields?.notes ?? result.error.message));
    if (!result.ok) return;
    setIsEditing(false);
    router.refresh();
  }

  if (isEditing) {
    return (
      <form onSubmit={handleSubmit} noValidate className={styles.notes}>
        <h2>Notes</h2>
        {error && <Message tone="bad">{error}</Message>}
        <TextArea label="Notes for officers" name="notes" rows={5} maxLength={2000} defaultValue={notes} autoFocus />
        <FormActions>
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Saving…" : "Save notes"}
          </Button>
          <Button look="text" onClick={() => setIsEditing(false)}>
            Cancel
          </Button>
        </FormActions>
      </form>
    );
  }

  return (
    <section className={styles.notes}>
      <h2>Notes</h2>
      <p className={notes ? styles.text : "muted"}>{notes || "Nothing written yet."}</p>
      <Button look="text" onClick={() => setIsEditing(true)}>
        {notes ? "Edit notes" : "Add notes"}
      </Button>
    </section>
  );
}
