import { chanceOfLuck } from "@/lib/insights/explain";
import { per10, type Per10 } from "@/lib/insights/kpis";
import type { SeasonEntry, SeasonRecords } from "@/lib/insights/records";
import { SMALLEST_SHARE } from "@/lib/insights/share";
import { hasReached, stageRank, STOP_REASONS, type StopReason } from "@/lib/schemas/shortlist";

/**
 * I4 Outcomes: do the shortlists work, and is Prism right? One student sent to three companies counts
 * three times here, so figures name entries, not students.
 */
export type SentGroup = "STRONG" | "GOOD" | "OTHERS" | "UNKNOWN";
const SENT_GROUPS: readonly SentGroup[] = ["STRONG", "GOOD", "OTHERS", "UNKNOWN"];

export interface Entries {
  count: number;
  entryIds: string[];
}
type Rated = Per10 & Pick<Entries, "entryIds">;

export interface OutcomeFigures {
  sent: Entries;
  offers: Entries;
  /**
   * By the group Prism gave when the list was sent. OTHERS were added by an officer although Prism called
   * them neither Strong nor Good, so their row is the KPI "Override success". UNKNOWN: no result then.
   */
  byGroup: (Rated & { group: SentGroup })[];
  byCompany: (Rated & { companyId: string; company: string })[];
  withoutOffer: Entries & {
    byReason: (Entries & { reason: StopReason })[];
    /** No reason yet, although others of that job got further. Someone should ask. */
    reasonMissing: Entries;
    /** No reason, and nobody of that job got further. */
    stillWaiting: Entries;
  };
}

export const sentGroupOf = ({ sentGroup }: Pick<SeasonEntry, "sentGroup">): SentGroup =>
  sentGroup === null ? "UNKNOWN" : sentGroup === "STRONG" || sentGroup === "GOOD" ? sentGroup : "OTHERS";

const entriesIn = (entries: readonly SeasonEntry[]): Entries => ({ count: entries.length, entryIds: entries.map(({ id }) => id) });
const rate = (entries: SeasonEntry[]): Rated => ({ ...per10(entries), entryIds: entries.map(({ id }) => id) });

export const sentEntries = ({ entries }: Pick<SeasonRecords, "entries">): SeasonEntry[] => entries.filter((entry) => hasReached(entry, "SENT"));

export function countOutcomes(records: SeasonRecords): OutcomeFigures {
  const sent = sentEntries(records);
  const jobOf = new Map(records.jobs.map((job) => [job.id, job]));
  const furthestOf = new Map([...Map.groupBy(sent, ({ jobId }) => jobId)].map(([jobId, all]) => [jobId, Math.max(...all.map(({ stage }) => stageRank(stage)))]));
  const byGroup = Map.groupBy(sent, sentGroupOf);
  const byCompany = Map.groupBy(sent, ({ jobId }) => jobOf.get(jobId)?.companyId ?? "");
  const withoutOffer = sent.filter((entry) => !hasReached(entry, "OFFER"));
  const noReason = withoutOffer.filter(({ stoppedBy }) => stoppedBy === null);
  const isPassed = ({ jobId, stage }: SeasonEntry) => stageRank(stage) < (furthestOf.get(jobId) ?? -1);

  return {
    sent: entriesIn(sent),
    offers: entriesIn(sent.filter((entry) => hasReached(entry, "OFFER"))),
    byGroup: SENT_GROUPS.filter((group) => group !== "UNKNOWN" || byGroup.has(group)).map((group) => ({ group, ...rate(byGroup.get(group) ?? []) })),
    byCompany: [...byCompany]
      .map(([companyId, all]) => ({ companyId, company: jobOf.get(all[0].jobId)?.company ?? "", ...rate(all) }))
      .sort((a, b) => b.sent - a.sent || a.company.localeCompare(b.company)),
    withoutOffer: {
      ...entriesIn(withoutOffer),
      byReason: STOP_REASONS.map((reason) => ({ reason, ...entriesIn(withoutOffer.filter(({ stoppedBy }) => stoppedBy === reason)) }))
        .filter(({ count }) => count > 0)
        .sort((a, b) => b.count - a.count),
      reasonMissing: entriesIn(noReason.filter(isPassed)),
      stillWaiting: entriesIn(noReason.filter((entry) => !isPassed(entry))),
    },
  };
}

const SURE = 0.05;

/** Claims a difference between the groups only when luck is unlikely. */
export function describeOutcomes({ sent, offers, byGroup }: OutcomeFigures): string {
  if (sent.count === 0) return "Nothing was sent yet, or no outcome was recorded.";
  const start = `${sent.count} sent, ${offers.count} ${offers.count === 1 ? "offer" : "offers"}.`;
  const [strong, good] = byGroup;
  if (strong.sent < SMALLEST_SHARE || good.sent < SMALLEST_SHARE) return `${start} Too few to compare Strong with Good.`;
  if (chanceOfLuck(strong.offers, strong.sent, good.offers, good.sent) > SURE) return `${start} No clear difference between Strong and Good yet.`;
  const isRight = strong.offers / strong.sent > good.offers / good.sent;
  return isRight ? `${start} Strong students get offers more often than Good ones.` : `${start} Good students get offers more often than Strong ones, so Prism's groups need a check.`;
}
