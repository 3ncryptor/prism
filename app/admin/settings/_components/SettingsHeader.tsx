import { PageHeader } from "@/components/layout/PageHeader";
import { Tabs } from "@/components/layout/Tabs";

const TABS = [
  { href: "/admin/settings", label: "Skills" },
  { href: "/admin/settings/roles", label: "Roles" },
  { href: "/admin/settings/scoring", label: "Scoring" },
  { href: "/admin/settings/officers", label: "Officers" },
];

/** The top of every settings page. */
export function SettingsHeader({ current }: { current: string }) {
  return (
    <>
      <PageHeader title="Settings" />
      <Tabs label="Settings" tabs={TABS} current={current} />
    </>
  );
}
