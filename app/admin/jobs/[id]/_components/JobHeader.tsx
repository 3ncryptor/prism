import type { ReactNode } from "react";
import Link from "next/link";
import { Crumb } from "@/components/layout/Crumb";
import { PageHeader } from "@/components/layout/PageHeader";
import styles from "./JobHeader.module.css";

/** Results, Shortlist and Why join here when features 4.3 to 4.6 build them. */
const TABS = { checklist: "Checklist" } as const;

interface JobHeaderProps {
  job: { id: string; title: string };
  company: { id: string; name: string };
  tab: keyof typeof TABS;
  /** One short line at the right of the tabs. */
  status: ReactNode;
}

/** The top of every page of a job. */
export function JobHeader({ job, company, tab, status }: JobHeaderProps) {
  return (
    <>
      <PageHeader
        title={
          <Crumb href={`/admin/companies/${company.id}`} label={company.name}>
            {job.title}
          </Crumb>
        }
      />
      <div className={styles.bar}>
        <nav aria-label="Job" className={styles.tabs}>
          {Object.entries(TABS).map(([path, label]) => (
            <Link key={path} href={`/admin/jobs/${job.id}/${path}`} aria-current={path === tab ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="muted">{status}</div>
      </div>
    </>
  );
}
