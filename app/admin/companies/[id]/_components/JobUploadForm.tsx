"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Message } from "@/components/ui/Status";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { callApi } from "@/lib/http/postJson";
import styles from "./JobUploadForm.module.css";

const MAX_MB = 4;

interface JobUploadFormProps {
  companyId: string;
  /** Where "Cancel" goes. Left out when the form is all there is on the page. */
  cancelTo?: string;
}

type Errors = Partial<Record<"title" | "role" | "file" | "form", string>>;

/** Says what is wrong before anything is sent. The server checks again. */
function findErrors(form: FormData): Errors {
  const file = form.get("file");
  const problem =
    !(file instanceof File) || file.size === 0
      ? "Choose a PDF file."
      : !/\.pdf$/i.test(file.name)
        ? "That is not a PDF. Save the job description as a PDF and try again."
        : file.size > MAX_MB * 1024 * 1024 && `That file is over ${MAX_MB} MB. Save a smaller one.`;
  return {
    ...(!String(form.get("title")).trim() && { title: "Enter the job's title." }),
    ...(!form.get("role") && { role: "Choose a role from the list." }),
    ...(problem && { file: problem }),
  };
}

/** Uploads a job description. The job then shows in the list while Prism drafts its checklist. */
export function JobUploadForm({ companyId, cancelTo }: JobUploadFormProps) {
  const router = useRouter();
  const [isSending, setIsSending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const found = findErrors(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setIsSending(true);
    const result = await callApi<{ job: { id: string } }>("POST", `/api/admin/companies/${companyId}/jobs`, form);
    if (result.ok) return router.push(`/admin/jobs/${result.data.job.id}/checklist`);
    setErrors(result.error.fields ?? { form: result.error.message });
    setIsSending(false);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      <h2>Upload a job description</h2>
      {errors.form && <Message tone="bad">{errors.form}</Message>}
      <Input label="Job title" name="title" maxLength={120} autoComplete="off" placeholder="AI Engineer Intern" error={errors.title} />
      <Select label="Role" name="role" defaultValue="" hint="Prism compares it with resumes for this role." error={errors.role}>
        <option value="" disabled>
          Choose a role
        </option>
        {Object.entries(RESUME_ROLES).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <Input
        label="Job description"
        name="file"
        type="file"
        accept="application/pdf,.pdf"
        hint={`PDF, up to ${MAX_MB} MB. The college's form works best.`}
        error={errors.file}
      />
      <FormActions>
        <Button type="submit" look="main" disabled={isSending}>
          {isSending ? "Uploading…" : "Upload"}
        </Button>
        {cancelTo && (
          <ButtonLink look="text" href={cancelTo}>
            Cancel
          </ButtonLink>
        )}
      </FormActions>
    </form>
  );
}
