import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { groupProblems, ROLE_NAMES, sayDuration, sayQuality } from "@/app/admin/quality/_components/qualityWords";
import { PageHeader } from "@/components/layout/PageHeader";
import { Meter } from "@/components/ui/Meter";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import { timeAgo } from "@/lib/format/timeAgo";
import { getQuality } from "@/lib/services/qualityService";

export const metadata: Metadata = { title: "Quality" };

const MEGABYTE = 1024 * 1024;
const inMegabytes = (bytes: number) => Math.round(bytes / MEGABYTE);

/** O7: whether Prism itself works, what is left of the free limits, and what went wrong. Spec: buildPlan.md section 8.7. */
export default async function QualityPage() {
  const { user } = await requireRole("ADMIN");
  const quality = await getQuality(user.id);
  const { usage, waiting, toSettle, medianRunSeconds, storage, lastBackupAt, checkedAt } = quality;
  const problems = groupProblems(quality.problems);
  const { pause } = waiting.reading;

  return (
    <div className="max-w-200">
      <PageHeader title={sayQuality(quality)} summary={pause && `Reading goes on ${soon(pause.until, checkedAt)}, by itself.`} />

      <section className="mt-10">
        <h2>AI requests left today</h2>
        {usage && usage.models.length > 0 ? (
          <>
            <p className="text-soft">All free. The counts start again {soon(new Date(usage.resetsAt), checkedAt)}.</p>
            <ul className="mt-4 grid gap-4">
              {usage.models.map(({ model, roles, requests, requestLimit }) => {
                const name = roles.map((role) => ROLE_NAMES[role]).join(", ");
                const left = requestLimit === null ? null : Math.max(0, requestLimit - requests);
                return (
                  <li key={model}>
                    <div className="flex flex-wrap justify-between gap-x-4">
                      <span className="font-medium">{name}</span>
                      <span className="text-soft tabular-nums">
                        {left === null ? `${requests} used, no limit set` : `${left} of ${requestLimit}`}
                      </span>
                    </div>
                    {left !== null && requestLimit !== null && <Meter label={`${name}, requests left`} value={left} max={requestLimit} />}
                    <span className="text-small text-soft">{model}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="text-soft">{usage ? "No AI model is in use." : "Not known while the AI service does not answer."}</p>
        )}
      </section>

      <section className="mt-10">
        <h2>What waits</h2>
        <dl className="mt-2">
          <Fact name="Resumes that AI has not read yet">{waiting.reading.count}</Fact>
          <Fact name="Uploads that are not opened yet">
            {waiting.uploads.count}
            {waiting.uploads.oldest && `, the oldest from ${timeAgo(waiting.uploads.oldest, checkedAt)}`}
          </Fact>
          <Fact name="Students in Needs a look, in open jobs">{toSettle > 0 ? <Link href="/admin">{toSettle} to settle</Link> : "0"}</Fact>
          <Fact name="Matching a job usually takes">{medianRunSeconds === null ? "No job matched in 30 days" : sayDuration(medianRunSeconds)}</Fact>
        </dl>
      </section>

      <section className="mt-10">
        <h2>{problems.length === 0 ? "No problems in the last 7 days" : "Problems in the last 7 days"}</h2>
        {problems.length > 0 && (
          <div className="mt-2">
            <Table caption="Problems in the last 7 days" stacks>
              <thead>
                <tr>
                  <th scope="col">What happened</th>
                  <th scope="col">During</th>
                  <th scope="col" data-number>
                    Times
                  </th>
                  <th scope="col">Last</th>
                </tr>
              </thead>
              <tbody>
                {problems.map(({ what, then, work, count, lastSeen }) => (
                  <tr key={`${what} ${work}`}>
                    <th scope="row">
                      {what}
                      <span className="block text-small font-normal text-soft">{then}</span>
                    </th>
                    <td data-label="During">{work}</td>
                    <td data-number data-label="Times">
                      {count}
                    </td>
                    <td data-label="Last">{timeAgo(lastSeen, checkedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2>Storage and backup</h2>
        <dl className="mt-2">
          <Fact name="Files and data">
            {inMegabytes(storage.usedBytes)} of {inMegabytes(storage.limitBytes)} MB
          </Fact>
          <Fact name="Last backup">{lastBackupAt ? timeAgo(lastBackupAt, checkedAt) : "No backups yet"}</Fact>
        </dl>
      </section>
    </div>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex flex-wrap justify-between gap-x-6 border-b border-line py-2">
    <dt className="text-soft">{name}</dt>
    <dd className="tabular-nums">{children}</dd>
  </div>
);

const HOUR_MS = 60 * 60 * 1000;
function soon(until: Date, now: Date): string {
  const hours = (until.getTime() - now.getTime()) / HOUR_MS;
  if (hours <= 0) return "in a moment";
  return hours < 1 ? `in ${Math.max(1, Math.round(hours * 60))} minutes` : `in ${Math.round(hours)} ${Math.round(hours) === 1 ? "hour" : "hours"}`;
}
