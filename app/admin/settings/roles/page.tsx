import type { Metadata } from "next";
import { SettingsHeader } from "@/app/admin/settings/_components/SettingsHeader";
import { Table } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/guard";
import { RESUME_ROLES, type ResumeRole } from "@/lib/config/resumeRoles";
import styles from "../page.module.css";

export const metadata: Metadata = { title: "Roles" };

/** The same meanings as ai/prism/judge/roles.py, in fewer words. */
const MEANINGS: Record<ResumeRole, string> = {
  SDE: "Building web, mobile, backend or systems software",
  AI: "Building with models, or training and testing them",
  DATA: "SQL, dashboards, statistics and data pipelines",
  PRODUCT: "User research, product specs and roadmaps",
  CONSULTING: "Case competitions, market research and client projects",
};

export default async function RolesPage() {
  await requireRole("ADMIN");

  return (
    <>
      <SettingsHeader current="/admin/settings/roles" />
      <p className={styles.lead}>
        Students choose a role for each resume. It helps you browse, and it decides between two resumes of one student that fit
        equally well. A role never leaves anyone out.
      </p>
      <Table caption="Roles">
        <tbody>
          {Object.entries(RESUME_ROLES).map(([role, label]) => (
            <tr key={role}>
              <th scope="row">{label}</th>
              <td>{MEANINGS[role as ResumeRole]}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
