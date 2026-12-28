import type { ComponentProps } from "react";
import Link from "next/link";
import { Status } from "@/components/ui/Status";
import type { Outcome } from "@/lib/services/studentResult";
import type { StudentJobResult } from "@/lib/services/studentResultService";
import styles from "./ResultCard.module.css";

const OUTCOMES: Record<Outcome, { tone: ComponentProps<typeof Status>["tone"]; icon?: "clock"; words: string }> = {
  STRONG: { tone: "good", words: "Strong match" },
  GOOD: { tone: "good", words: "Good match" },
  PARTIAL: { tone: "warning", words: "Partial match" },
  FEW: { tone: "quiet", words: "Not a close match" },
  CHECKING: { tone: "quiet", icon: "clock", words: "Your placement officer is checking this one" },
  NOT_ELIGIBLE: { tone: "quiet", words: "Not eligible" },
};

/** One job. Words only: a number or a place would invite comparing. */
export function ResultCard({ result }: { result: StudentJobResult }) {
  const { company, title, outcome, shown, unclear, notMet, missingFacts } = result;
  const { words, ...look } = OUTCOMES[outcome];

  return (
    <section className={styles.result}>
      <h2>
        {company}, {title}
      </h2>
      <p>
        <Status {...look}>{words}</Status>
      </p>
      {notMet.map((rule) => (
        <p key={rule}>{rule}</p>
      ))}
      {missingFacts.length > 0 && (
        <p>
          Prism doesn&apos;t know your {new Intl.ListFormat("en").format(missingFacts)}. <Link href="/student/profile">Add it in My facts</Link>
        </p>
      )}
      {(shown.length > 0 || unclear.length > 0) && (
        <dl className={styles.items}>
          {shown.length > 0 && (
            <div>
              <dt>Shown</dt>
              <dd>
                <ul>
                  {shown.map(({ text, where }) => (
                    <li key={text}>
                      {text}
                      {where && <span className="muted"> in {where}</span>}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
          {unclear.length > 0 && (
            <div>
              <dt>Not clear</dt>
              <dd>
                {unclear.map(({ help, items }) => (
                  <div key={help} className={styles.gap}>
                    {items.join(", ")}
                    <p className="muted">{help}</p>
                  </div>
                ))}
                <p>
                  <Link href="/student">Update my resume</Link>
                </p>
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}
