import type { ProofView } from "@/lib/services/resultService";
import styles from "./ProofQuote.module.css";

const TYPES: Record<ProofView["type"], string> = {
  PROJECT: "Project", JOB: "Job", CLUB: "Club", CERTIFICATE: "Certificate", ACHIEVEMENT: "Achievement", SKILL_LIST: "Skills list", OTHER: "Entry",
};

interface ProofQuoteProps {
  proof: ProofView;
  /** Null when the student has replaced the resume, so its PDF can't be opened. */
  resumeId: string | null;
}

export const resumeFileUrl = (resumeId: string, page: number | null = null) =>
  `/api/admin/resumes/${resumeId}/file${page ? `#page=${page}` : ""}`;

/** A line of a resume. It opens the PDF at the page of the line. */
export function ProofQuote({ proof: { quote, entry, type, page }, resumeId }: ProofQuoteProps) {
  // The skills list has no title of its own.
  const source = type === "SKILL_LIST" ? TYPES[type] : `${TYPES[type]}: ${entry}`;
  const words = `"${quote}"`;
  return (
    <>
      {resumeId ? (
        <a href={resumeFileUrl(resumeId, page)} target="_blank" rel="noreferrer" className={styles.quote}>
          {words}
          <span className="visually-hidden"> Opens the PDF in a new tab.</span>
        </a>
      ) : (
        <span>{words}</span>
      )}{" "}
      <span className="muted small">
        {source}
        {resumeId && (page ? `, page ${page}` : ". Line not found in the PDF, so this opens page 1.")}
      </span>
    </>
  );
}
