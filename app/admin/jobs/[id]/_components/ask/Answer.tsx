import type { ReactNode } from "react";
import Link from "next/link";
import { answerParts } from "@/app/admin/jobs/[id]/_components/ask/answerParts";
import { resumeFileUrl } from "@/components/shared/ProofQuote";
import type { TurnView } from "@/lib/services/assistantService";

export const Question = ({ children }: { children: ReactNode }) => (
  <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-selected px-3 py-2 wrap-anywhere">{children}</p>
);

/** One question with its answer, the lines it rests on, and where to go next. */
export function Answer({ turn, jobId }: { turn: TurnView; jobId: string }) {
  const { question, answer, table, proof, changes, studentsSearched } = turn;
  const nameOf = (label: string) => turn.students.find((student) => student.label === label)?.name;
  return (
    <>
      <Question>
        {answerParts(question)
          .map((part) => (part.kind === "TEXT" ? part.text : (nameOf(part.label) ?? part.label)))
          .join("")}
      </Question>
      <div className="grid gap-3 wrap-anywhere">
        <p className="whitespace-pre-line">
          <Words text={answer} turn={turn} />
        </p>
        {table && (
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="What was found">
            <table className="w-full text-small">
              <thead>
                <tr>
                  {table.columns.map((column) => (
                    <th key={column} scope="col" className="border-b border-line py-1.5 pr-3 text-left font-medium">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, index) => (
                  <tr key={index}>
                    {row.map((cell, column) => (
                      <td key={column} className="border-b border-line py-1.5 pr-3 align-top">
                        <Words text={cell} turn={turn} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {proof.length > 0 && (
          <ol aria-label="From the resumes" className="grid gap-2">
            {proof.map(({ label, studentId, resumeId, title, quote }) => (
              <li key={label} className="rounded-lg bg-sunk px-3 py-2 text-small">
                <p>
                  <b className="mr-1.5 font-medium">{label.slice(1)}</b>
                  {turn.students.find((student) => student.studentId === studentId)?.name}, {title}
                </p>
                <p className="mt-0.5">&quot;{quote}&quot;</p>
                <a href={resumeFileUrl(resumeId)} target="_blank" rel="noreferrer">
                  Open the PDF<span className="visually-hidden"> in a new tab</span>
                </a>
              </li>
            ))}
          </ol>
        )}
        {studentsSearched !== null && (
          <p className="text-small text-soft">
            Searched the resumes of {studentsSearched} {studentsSearched === 1 ? "student" : "students"}.
          </p>
        )}
        {changes.length > 0 && (
          <p className="text-small text-soft">
            Nothing was changed. <Link href={`/admin/jobs/${jobId}/checklist`}>Open the criteria</Link>
          </p>
        )}
      </div>
    </>
  );
}

/** Text of the AI. It is never read as HTML, and only names and numbers become links. */
function Words({ text, turn }: { text: string; turn: TurnView }) {
  return answerParts(text).map((part, index) => {
    if (part.kind === "TEXT") return part.text;
    if (part.kind === "PROOF") {
      return (
        <span key={index} className="ml-0.5 text-small text-soft">
          [{part.label.slice(1)}]
        </span>
      );
    }
    const student = turn.students.find(({ label }) => label === part.label);
    if (!student) return part.label;
    return (
      <Link key={index} href={`/admin/students/${student.studentId}`}>
        {student.name}
      </Link>
    );
  });
}
