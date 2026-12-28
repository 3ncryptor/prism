import { MAX_COMPARED, NotEligibleTable, ResultsTable } from "@/app/admin/jobs/[id]/results/_components/ResultsTable";
import { resultsUrl } from "@/app/admin/jobs/[id]/results/_components/resultsUrl";
import type { useResultList } from "@/app/admin/jobs/[id]/results/_components/useResultList";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Message } from "@/components/ui/Status";
import { GROUP_NAMES } from "@/lib/results/words";
import { GROUPS, type Group } from "@/lib/schemas/run";
import styles from "./ResultsView.module.css";

interface GroupListProps {
  jobId: string;
  list: ReturnType<typeof useResultList>;
  isListed: (studentId: string) => boolean;
  onOpen: (studentId: string) => void;
  ticked: string[];
  onTick: (studentId: string) => void;
  onCompare: () => void;
}

/** The next group that has students. Nobody goes on from there to those who can't apply. */
const nextGroup = (group: Group, counts: Partial<Record<Group, number>>) =>
  GROUPS.slice(GROUPS.indexOf(group) + 1).find((name) => name !== "NOT_ELIGIBLE" && counts[name]);

/** The whole list of a group, with search and compare. */
export function GroupList({ jobId, list, isListed, onOpen, ticked, onTick, onCompare }: GroupListProps) {
  const { group, counts, page, search, setSearch, error, loadMore } = list;
  const next = nextGroup(group, counts);
  const name = GROUP_NAMES[group];

  if (!counts[group]) {
    return (
      <div className={styles.empty}>
        <p>{group === "NEEDS_LOOK" ? "Nothing needs a look." : group === "NOT_ELIGIBLE" ? "No rule shut anyone out." : `No one is in ${name}.`}</p>
        {group === "STRONG" && <p className="muted">No resume shows enough of the must-haves. A shorter checklist may help.</p>}
        {next && (
          <p>
            <ButtonLink look="text" href={resultsUrl(jobId, next)}>{`Show ${GROUP_NAMES[next]}, ${counts[next]}`}</ButtonLink>
          </p>
        )}
      </div>
    );
  }

  const table = { rows: page?.rows ?? [], isListed, onOpen };
  return (
    <>
      <div className={styles.tools}>
        <input
          id="search"
          type="search"
          className={styles.search}
          aria-label={`Search names in ${name}`}
          placeholder={`Search names in ${name}`}
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {group !== "NOT_ELIGIBLE" && (
          <Button onClick={onCompare} disabled={ticked.length < 2}>
            {ticked.length < 2 ? `Tick 2 or ${MAX_COMPARED} to compare` : `Compare ${ticked.length}`}
          </Button>
        )}
      </div>
      {error && <Message tone="bad">{error}</Message>}
      {page && page.total === 0 ? (
        <p role="status" className={styles.empty}>
          No name in {name} matches &quot;{search.trim()}&quot;.
        </p>
      ) : !page ? (
        <p role="status" className={`muted ${styles.empty}`}>
          Searching…
        </p>
      ) : (
        <>
          {group === "NOT_ELIGIBLE" ? <NotEligibleTable {...table} /> : <ResultsTable {...table} caption={name} ticked={ticked} onTick={onTick} />}
          <div className={styles.end}>
            <p className="muted">
              {page.nextCursor ? `${page.rows.length} of ${page.total} ${name} shown` : `${page.total} ${name} shown`}
            </p>
            {page.nextCursor ? (
              <Button onClick={loadMore}>Show more</Button>
            ) : (
              next && <ButtonLink href={resultsUrl(jobId, next)}>{`Show ${GROUP_NAMES[next]}, ${counts[next]}`}</ButtonLink>
            )}
          </div>
        </>
      )}
    </>
  );
}
