import type { ProofView } from "@/lib/services/resultService";

const TYPES: Record<ProofView["type"], string> = {
  PROJECT: "Project",
  JOB: "Job",
  CLUB: "Club",
  CERTIFICATE: "Certificate",
  ACHIEVEMENT: "Achievement",
  SKILL_LIST: "Skills list",
  OTHER: "Entry",
};

export const resumeFileUrl = (resumeId: string, page: number | null = null) => `/api/admin/resumes/${resumeId}/file${page ? `#page=${page}` : ""}`;

interface ProofQuoteProps {
  proof: ProofView;
  /** Null when the student has replaced the resume, so its PDF can't be opened. */
  resumeId: string | null;
  /** This is the line the resume shows now. */
  isShown: boolean;
  onShow: () => void;
}

/** A line of a resume. Pressing it marks the line in the resume beside it. */
export function ProofQuote({ proof: { quote, entry, type, page }, resumeId, isShown, onShow }: ProofQuoteProps) {
  // The skills list has no title of its own.
  const source = type === "SKILL_LIST" ? TYPES[type] : `${TYPES[type]}: ${entry}`;
  const words = `"${quote}"`;
  if (!resumeId) {
    return (
      <>
        <p className="[overflow-wrap:anywhere]">{words}</p>
        <p className="text-small text-soft">{source}</p>
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-pressed={isShown}
        title="Show it in the resume"
        onClick={onShow}
        className={
          "-mx-2 block rounded-lg px-2 py-1 text-left transition-colors duration-150 [overflow-wrap:anywhere] hover:bg-hover " +
          "aria-pressed:bg-selected max-sm:min-h-11"
        }
      >
        {words}
      </button>
      <p className="text-small text-soft">
        <a href={resumeFileUrl(resumeId, page)} target="_blank" rel="noreferrer" className="text-soft">
          {source}
          <span className="sr-only">. Opens the PDF in a new tab.</span>
        </a>
        {page ? `, page ${page}` : ". Line not found in the PDF"}
      </p>
    </>
  );
}
