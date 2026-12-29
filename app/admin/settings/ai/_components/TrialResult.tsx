import { Status } from "@/components/ui/Status";
import type { AiTrial } from "@/lib/schemas/aiGuidance";

/** One sample before and after, and what the new answers were checked for. */
export function TrialResult({ trial: { sample, now, changed, checks, passed } }: { trial: AiTrial }) {
  const answers = [
    { label: "Sample", text: sample },
    { label: "Now", text: now },
    { label: "With your change", text: changed },
  ];
  return (
    <section aria-label="What your change does" className="mt-6 animate-fade rounded-xl bg-sunk p-4">
      <h3 className="font-medium">
        {passed ? "It passed. This is what changes." : "This version can't be used. Change the guidance and try again."}
      </h3>
      <dl className="mt-4 grid gap-4">
        {answers.map(({ label, text }) => (
          <div key={label} className="grid gap-1 frame:grid-cols-[128px_1fr] frame:gap-4">
            <dt className="text-soft">{label}</dt>
            <dd className="[overflow-wrap:anywhere] whitespace-pre-line">{text}</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-4 grid gap-1 border-t border-line pt-4">
        {checks.map(({ name, passed: isGood }) => (
          <li key={name}>
            <Status tone={isGood ? "good" : "bad"}>
              {name}
              {!isGood && ": failed"}
            </Status>
          </li>
        ))}
      </ul>
    </section>
  );
}
