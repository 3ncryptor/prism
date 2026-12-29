import type { Metadata } from "next";
import { InviteForm } from "@/app/admin/settings/_components/InviteForm";
import { SettingsHeader } from "@/app/admin/settings/_components/SettingsHeader";
import { Status } from "@/components/ui/Status";
import { requireRole } from "@/lib/auth/guard";
import { listOfficers } from "@/lib/services/officerInviteService";

export const metadata: Metadata = { title: "Placement team" };

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

export default async function TeamPage() {
  await requireRole("ADMIN");
  const { officers, invited } = await listOfficers();

  return (
    <>
      <SettingsHeader
        current="/admin/settings/team"
        title={officers.length === 1 ? "You are the only one on the placement team" : `${officers.length} people are on the placement team`}
        summary="Everyone here can see every student and change every job."
      />
      <div className="mt-6 max-w-120">
        <ul className="mb-8 border-t border-line">
          {officers.map(({ id, name, email }) => (
            <li key={id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line py-2 [overflow-wrap:anywhere]">
              <span className="font-medium">{name}</span>
              <span className="text-soft">{email}</span>
            </li>
          ))}
          {invited.map(({ id, email, expiresAt }) => (
            <li key={id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line py-2 [overflow-wrap:anywhere]">
              <span>{email}</span>
              <Status tone="quiet" icon="clock">
                Invited, link works until {day.format(expiresAt)}
              </Status>
            </li>
          ))}
        </ul>
        <InviteForm />
      </div>
    </>
  );
}
