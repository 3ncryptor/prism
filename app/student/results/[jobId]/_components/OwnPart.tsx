import Link from "next/link";
import { sayMatch } from "@/app/student/results/_components/outcomeWords";
import { ButtonLink } from "@/components/ui/Button";
import { SkillSquare } from "@/components/student/SkillLevel";
import type { StudentResult } from "@/lib/services/studentResult";

/** What the student's own resume showed. Words only: a number or a place would invite comparing. */
export function OwnPart({ own: { outcome, shown, unclear, notMet, missingFacts } }: { own: StudentResult }) {
  const gaps = unclear.flatMap(({ help, items }) => items.map((text) => ({ text, help })));
  return (
    <>
      {notMet.length > 0 && (
        <ul className="mt-4 text-medium">
          {notMet.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      )}
      {missingFacts.length > 0 && (
        <p className="mt-4">
          Prism doesn&apos;t know your {new Intl.ListFormat("en").format(missingFacts)}. <Link href="/student/profile">Add it to your facts</Link>
        </p>
      )}
      {(shown.length > 0 || gaps.length > 0) && (
        <section className="mt-10">
          <h2>What your resume showed</h2>
          {outcome !== "CHECKING" && <p className="mt-1 text-soft">{sayMatch(outcome)}</p>}
          <ul className="mt-2">
            {gaps.map(({ text, help }) => (
              <li key={text} className="flex gap-2 border-b border-line py-2">
                <span className="flex h-5 items-center">
                  <SkillSquare level={help.startsWith("Not found") ? "MISSING" : "LISTED"} />
                </span>
                <div className="min-w-0">
                  <h3>{text}</h3>
                  <p className="text-soft">{help}</p>
                </div>
              </li>
            ))}
            {shown.map(({ text, where }) => (
              <li key={text} className="flex gap-2 border-b border-line py-2">
                <span className="flex h-5 items-center">
                  <SkillSquare level="SHOWN" />
                </span>
                <div className="min-w-0">
                  <h3>{text}</h3>
                  <p className="text-soft">{where ? `Shown in ${where}` : "Shown"}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {gaps.length > 0 && (
        <ButtonLink look="main" href="/student/resumes" className="mt-6">
          Fix my resume
        </ButtonLink>
      )}
    </>
  );
}
