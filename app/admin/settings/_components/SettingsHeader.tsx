import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/layout/Tabs";

const TABS = [
  { href: "/admin/settings", label: "Skills" },
  { href: "/admin/settings/roles", label: "Criteria by role" },
  { href: "/admin/settings/ai", label: "AI instructions" },
  { href: "/admin/settings/scoring", label: "Scoring" },
  { href: "/admin/settings/team", label: "Placement team" },
];

interface SettingsHeaderProps {
  current: string;
  title: ReactNode;
  summary?: ReactNode;
}

/** The top of every settings page: where you are, then what this page says. */
export function SettingsHeader({ current, title, summary }: SettingsHeaderProps) {
  return (
    <>
      <Tabs label="Settings" tabs={TABS} current={current} className="mt-0" />
      <div className="mt-8 max-w-184">
        <PageHeader title={title} summary={summary} />
      </div>
    </>
  );
}
