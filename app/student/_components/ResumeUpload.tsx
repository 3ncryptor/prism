"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Message } from "@/components/ui/Status";
import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";
import { callApi } from "@/lib/http/postJson";
import styles from "./ResumeUpload.module.css";

const MAX_MB = 4;

interface ResumeUploadProps {
  /** Opens the form with this role chosen. */
  replaces?: ResumeRole;
  /** Roles that have a resume in use, which a new one replaces. */
  rolesInUse: ResumeRole[];
}

/** Says what is wrong before anything is sent. The server checks again. */
function problemWith(file: FormDataEntryValue | null): string | undefined {
  if (!(file instanceof File) || file.size === 0) return "Choose a PDF file.";
  if (!/\.pdf$/i.test(file.name)) return "That is not a PDF. Export your resume as a PDF and try again.";
  if (file.size > MAX_MB * 1024 * 1024) return `That file is over ${MAX_MB} MB. Export a smaller one.`;
}

export function ResumeUpload({ replaces, rolesInUse }: ResumeUploadProps) {
  const router = useRouter();
  const [role, setRole] = useState<ResumeRole | "">(replaces ?? "");
  const [isSending, setIsSending] = useState(false);
  const [errors, setErrors] = useState<{ file?: string; role?: string; form?: string }>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = problemWith(form.get("file"));
    if (file) return setErrors({ file });

    setErrors({});
    setIsSending(true);
    const result = await callApi<{ resume: { id: string } }>("POST", "/api/resumes", form);
    if (result.ok) return router.push(`/student/resumes/${result.data.resume.id}`);
    const { fields, message } = result.error;
    setErrors(fields ?? { form: message });
    setIsSending(false);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      <h2>Upload a resume</h2>
      {errors.form && <Message tone="bad">{errors.form}</Message>}
      <Input
        label="Resume"
        name="file"
        type="file"
        accept="application/pdf,.pdf"
        hint={`PDF with real text, up to ${MAX_MB} MB`}
        error={errors.file}
      />
      <Select
        label="Role"
        name="role"
        value={role}
        onChange={(event) => setRole(event.target.value as ResumeRole)}
        hint={role && rolesInUse.includes(role) ? `Takes the place of your ${RESUME_ROLES[role]} resume once it is read.` : undefined}
        error={errors.role}
      >
        <option value="" disabled>
          Choose a role
        </option>
        {Object.entries(RESUME_ROLES).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <FormActions>
        <Button type="submit" look="main" disabled={isSending}>
          {isSending ? "Uploading…" : "Upload"}
        </Button>
        {/* Without a resume there is nothing else on the page to go back to. */}
        {rolesInUse.length > 0 && (
          <ButtonLink look="text" href="/student">
            Cancel
          </ButtonLink>
        )}
      </FormActions>
    </form>
  );
}
