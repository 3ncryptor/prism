import { ResumeStatus } from "@/app/student/_components/ResumeStatus";
import { ButtonLink } from "@/components/ui/Button";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { timeAgo } from "@/lib/format/timeAgo";
import type { ResumeView } from "@/lib/services/resumeService";
import styles from "./ResumeRow.module.css";

interface ResumeRowProps {
  resume: ResumeView & { skillsWithoutProof: number };
}

export function ResumeRow({ resume }: ResumeRowProps) {
  const { id, role, fileName, status, error, createdAt, skillsWithoutProof: count } = resume;

  return (
    <li className={styles.row}>
      <div>
        <h2>{RESUME_ROLES[role]}</h2>
        <p className={`muted ${styles.file}`}>
          {fileName}, uploaded {timeAgo(createdAt)}
        </p>
        {status === "FAILED" && <p>{error?.message}</p>}
        {status === "READY" && count > 0 && (
          <p>{count === 1 ? "1 skill has no proof yet." : `${count} skills have no proof yet.`}</p>
        )}
      </div>
      <div className={styles.end}>
        <ResumeStatus resume={resume} />
        <ButtonLink href={`/student/resumes/${id}`} aria-label={`Open ${RESUME_ROLES[role]}, ${fileName}`}>
          Open
        </ButtonLink>
      </div>
    </li>
  );
}
