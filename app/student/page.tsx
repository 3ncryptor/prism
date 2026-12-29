import type { Metadata } from "next";
import { AskedSkills } from "@/app/student/_components/AskedSkills";
import { ProcessPath } from "@/app/student/_components/ProcessPath";
import { ResumeUpload } from "@/app/student/_components/ResumeUpload";
import { sayWhereYouStand } from "@/app/student/_components/homeWords";
import { CompanyMark } from "@/components/shared/CompanyMark";
import { RefreshWhileReading } from "@/components/shared/RefreshWhileReading";
import { ButtonLink } from "@/components/ui/Button";
import { Status } from "@/components/ui/Status";
import { requireRole } from "@/lib/auth/guard";
import { RESUME_ROLES } from "@/lib/config/resumeRoles";
import { getStudentHome, type StudentHome } from "@/lib/services/studentHomeService";

export const metadata: Metadata = { title: "Home" };
// A visit may restart the job runner, which works after the page is sent (lib/jobs/enqueue.ts).
export const maxDuration = 300;

/** Where the student stands and what to do next. Spec: buildPlan.md section 8.8. */
export default async function StudentHomePage() {
  const { user } = await requireRole("STUDENT");
  const home = await getStudentHome(user.id);
  const { resumes, isReading, inProcess, asked } = home;
  const { title, summary } = sayWhereYouStand(home);

  return (
    <>
      <h1>{title}</h1>
      {summary && <p className="mt-1 text-soft">{summary}</p>}
      {isReading && <RefreshWhileReading />}
      {inProcess.map(({ jobId, company, title: job, progress }) => (
        <section key={jobId} className="mt-8">
          <div className="flex items-center gap-2">
            <CompanyMark name={company} />
            <div className="min-w-0 flex-1">
              <h2>{job}</h2>
              <p className="text-soft">{company}</p>
            </div>
            <Status tone="good">In process</Status>
          </div>
          <ProcessPath progress={progress} />
        </section>
      ))}
      {resumes.length === 0 ? <ResumeUpload rolesInUse={[]} /> : <NextSteps home={home} />}
      <AskedSkills asked={asked} />
    </>
  );
}

function NextSteps({ home: { resumes, news, missingFacts } }: { home: StudentHome }) {
  const inUse = resumes.filter(({ isPublished }) => isPublished);
  const steps: { key: string; title: string; why: string; href: string; button: string }[] = [
    ...news.map(({ jobId, company, title }) => ({
      key: jobId,
      title: `${company}'s results are out`,
      why: title,
      href: `/student/results/${jobId}`,
      button: "Open",
    })),
    ...inUse
      .filter(({ linesToFix }) => linesToFix)
      .map(({ id, role, linesToFix }) => ({
        key: id,
        title: `Fix ${linesToFix} ${linesToFix === 1 ? "line" : "lines"} in your ${RESUME_ROLES[role]} resume`,
        why: "The most useful comes first",
        href: `/student/resumes/${id}`,
        button: "Review",
      })),
    ...(missingFacts.length > 0
      ? [
          {
            key: "facts",
            title: `Add your ${new Intl.ListFormat("en").format(missingFacts)}`,
            why: "Companies filter on it, and unknown means a person has to check",
            href: "/student/profile",
            button: "Add",
          },
        ]
      : []),
  ];
  if (steps.length === 0) return null;
  return (
    <section className="mt-10">
      <h2>What to do next</h2>
      <ul className="mt-2">
        {steps.map(({ key, title, why, href, button }, index) => (
          <li key={key} className="flex items-center gap-4 border-b border-line py-4">
            <div className="min-w-0 flex-1">
              <h3>{title}</h3>
              <p className="text-small text-soft">{why}</p>
            </div>
            <ButtonLink href={href} look={index === 0 ? "main" : "plain"}>
              {button}
            </ButtonLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
