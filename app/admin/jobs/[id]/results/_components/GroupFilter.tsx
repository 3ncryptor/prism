"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import { DOT_FIELD_WIDTH, dotFieldHeight, drawDots, MAX_DOTS } from "@/components/shared/dots";
import { GROUP_NAMES } from "@/lib/results/words";
import { GROUPS, type Group } from "@/lib/schemas/run";
import styles from "./GroupFilter.module.css";

const ELIGIBLE = GROUPS.filter((group) => group !== "NOT_ELIGIBLE");

interface GroupFilterProps {
  jobId: string;
  group: Group;
  counts: Partial<Record<Group, number>>;
}

/** Every group with its size. The dots show the same, one per student, and a click on them does the same. */
export function GroupFilter({ jobId, group: current, counts }: GroupFilterProps) {
  const router = useRouter();
  const total = ELIGIBLE.reduce((sum, group) => sum + (counts[group] ?? 0), 0);
  const out = counts.NOT_ELIGIBLE ?? 0;
  const open = (group: Group) => router.push(resultsUrl(jobId, group));
  const look = (group: Group) => `${styles[group]} ${group === current ? "" : styles.other}`;
  const parts = ELIGIBLE.map((group, index) => {
    const from = ELIGIBLE.slice(0, index).reduce((sum, name) => sum + (counts[name] ?? 0), 0);
    return { group, from, to: from + (counts[group] ?? 0) };
  }).filter(({ from, to }) => to > from);

  return (
    <div className={styles.filter}>
      <nav aria-label="Groups" className={styles.labels}>
        {GROUPS.map((group) => (
          <Link key={group} href={resultsUrl(jobId, group)} aria-current={group === current ? "true" : undefined} scroll={false}>
            <i className={`${styles.key} ${styles[group]}`} />
            {GROUP_NAMES[group]} <b>{counts[group] ?? 0}</b>
          </Link>
        ))}
      </nav>
      {/* The labels above say and do the same, so screen readers and the keyboard skip the drawing. */}
      <div aria-hidden="true">
        {total > 0 && total <= MAX_DOTS && (
          <svg viewBox={`0 0 ${DOT_FIELD_WIDTH} ${dotFieldHeight(total)}`} className={styles.dots}>
            {parts.map(({ group, from, to }) => (
              <path key={group} d={drawDots(from, to, group === "NEEDS_LOOK" ? 3.4 : 4)} className={look(group)} onClick={() => open(group)} />
            ))}
          </svg>
        )}
        {total > 0 && (
          <div className={`${styles.bar} ${total > MAX_DOTS ? "" : styles.phone}`}>
            {parts.map(({ group, from, to }) => (
              <div key={group} style={{ flexGrow: to - from }} className={look(group)} onClick={() => open(group)} />
            ))}
          </div>
        )}
        {out > 0 && out <= MAX_DOTS && (
          <svg viewBox={`0 0 ${DOT_FIELD_WIDTH} ${dotFieldHeight(out)}`} className={`${styles.dots} ${styles.small}`}>
            <path d={drawDots(0, out, 3)} className={look("NOT_ELIGIBLE")} onClick={() => open("NOT_ELIGIBLE")} />
          </svg>
        )}
      </div>
    </div>
  );
}
