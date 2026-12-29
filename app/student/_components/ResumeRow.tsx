import Link from "next/link";
import { ChevronRight, FileText } from "lucide-react";
import { ResumeStatus } from "@/app/student/_components/ResumeStatus";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { timeAgo } from "@/lib/format/timeAgo";
import type { ListedResume } from "@/lib/services/resumeService";

/** The whole row opens the resume. */
export function ResumeRow({ resume }: { resume: ListedResume }) {
  const { id, role, fileName, status, error, createdAt } = resume;
  return (
    <li className="relative flex items-center gap-4 border-b border-line py-4 transition-colors duration-150 hover:bg-hover sm:-mx-4 sm:rounded-lg sm:px-4">
      <span aria-hidden="true" className="grid h-12 w-9 flex-none place-items-center rounded-md bg-float text-soft shadow-low max-sm:hidden">
        <FileText className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <h2>
          <Link href={`/student/resumes/${id}`} className="text-ink no-underline after:absolute after:inset-0 hover:no-underline">
            {RESUME_ROLES[role]}
          </Link>
        </h2>
        <p className="text-small text-soft [overflow-wrap:anywhere]">
          {fileName}, uploaded {timeAgo(createdAt)}
        </p>
        {status === "FAILED" ? <p>{error?.message}</p> : status === "READY" && <p>{sayWhatIsLeft(resume)}</p>}
      </div>
      <ResumeStatus resume={resume} />
      <ChevronRight aria-hidden="true" className="size-4 flex-none text-soft" />
    </li>
  );
}

function sayWhatIsLeft({ linesToFix, skillsWithoutProof: skills }: ListedResume): string | null {
  if (linesToFix) return `${linesToFix} ${linesToFix === 1 ? "line" : "lines"} to fix`;
  if (skills > 0) return `${skills} ${skills === 1 ? "skill has" : "skills have"} no proof yet`;
  return linesToFix === 0 ? "Nothing to fix" : null;
}
