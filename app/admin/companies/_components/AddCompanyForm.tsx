"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { callApi } from "@/lib/http/postJson";
import styles from "./AddCompanyForm.module.css";

/** Opens the new company's page, where its first JD is uploaded. */
export function AddCompanyForm({ canCancel = false }: { canCancel?: boolean }) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    const { name } = Object.fromEntries(new FormData(event.currentTarget));
    const result = await callApi<{ company: { id: string } }>("POST", "/api/admin/companies", { name });
    if (result.ok) return router.push(`/admin/companies/${result.data.company.id}`);
    setError(result.error.fields?.name ?? result.error.message);
    setIsSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      {/* The officer just asked for this form, so typing can start at once. */}
      <Input label="Company name" name="name" maxLength={100} autoComplete="off" autoFocus={canCancel} error={error} />
      <FormActions>
        <Button type="submit" look="main" disabled={isSaving}>
          {isSaving ? "Adding…" : "Add company"}
        </Button>
        {canCancel && (
          <ButtonLink look="text" href="/admin/companies">
            Cancel
          </ButtonLink>
        )}
      </FormActions>
    </form>
  );
}
