import { Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import type { TodayView } from "@/lib/services/todayService";

/** Until all three are done there is nothing to count. */
export function FirstSteps({ setup: { hasCompany, hasJob, hasStudents } }: Pick<TodayView, "setup">) {
  const steps = [
    { isDone: hasCompany, title: "Add a company", text: "The one that is hiring.", href: "/admin/companies?add=", action: "Add company" },
    {
      isDone: hasJob,
      title: "Upload its job description",
      text: "Prism reads the PDF and drafts the criteria.",
      href: "/admin/companies",
      action: "Open companies",
    },
    {
      isDone: hasStudents,
      title: "Let students upload their resumes",
      text: "They sign up with their college email. Nothing to do for you.",
      href: null,
      action: "",
    },
  ];
  const next = steps.find(({ isDone, href }) => !isDone && href);
  return (
    <ol className="mt-6 grid max-w-160 divide-y divide-line border-y border-line">
      {steps.map((step, index) => (
        <li key={step.title} className="flex items-center gap-3.5 py-3.5">
          <i
            aria-hidden="true"
            className={`grid size-6 flex-none place-items-center rounded-full text-small font-semibold not-italic ${step.isDone ? "bg-good-soft text-good" : "bg-press"}`}
          >
            {step.isDone ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
          </i>
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {step.title}
              {step.isDone && <span className="visually-hidden"> done</span>}
            </p>
            <p className="text-small text-soft">{step.text}</p>
          </div>
          {step === next && step.href && (
            <ButtonLink look="main" href={step.href}>
              {step.action}
            </ButtonLink>
          )}
        </li>
      ))}
    </ol>
  );
}
