import type { Metadata } from "next";
import { InviteOfficerForm } from "@/app/admin/settings/_components/InviteOfficerForm";
import { SettingsHeader } from "@/app/admin/settings/_components/SettingsHeader";
import { Status } from "@/components/ui/Status";
import { requireRole } from "@/lib/auth/guard";
import { listOfficers } from "@/lib/services/officerInviteService";
import styles from "../page.module.css";

export const metadata: Metadata = { title: "Officers" };

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

export default async function OfficersPage() {
  await requireRole("ADMIN");
  const { officers, invited } = await listOfficers();

  return (
    <>
      <SettingsHeader current="/admin/settings/officers" />
      <div className={styles.narrow}>
        <ul className={styles.people}>
          {officers.map(({ id, name, email }) => (
            <li key={id}>
              <strong>{name}</strong>
              <span className="muted">{email}</span>
            </li>
          ))}
          {invited.map(({ id, email, expiresAt }) => (
            <li key={id}>
              <span>{email}</span>
              <Status tone="quiet" icon="clock">
                Invited, link works until {day.format(expiresAt)}
              </Status>
            </li>
          ))}
        </ul>
        <InviteOfficerForm />
      </div>
    </>
  );
}
