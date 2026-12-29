import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddSkillForm } from "@/app/admin/settings/_components/AddSkillForm";
import { EditSkillForm } from "@/app/admin/settings/_components/EditSkillForm";
import { SettingsHeader } from "@/app/admin/settings/_components/SettingsHeader";
import { SkillTable } from "@/app/admin/settings/_components/SkillTable";
import { requireRole } from "@/lib/auth/guard";
import { listSkillRows } from "@/lib/services/skillService";

export const metadata: Metadata = { title: "Skills" };

/** O8. `?add=` opens the form for a new skill, `?edit=docker` the one for a known skill. Spec: buildPlan.md section 8.7. */
export default async function SkillsPage({ searchParams }: PageProps<"/admin/settings">) {
  await requireRole("ADMIN");
  const { add, edit } = await searchParams;
  const skills = await listSkillRows();
  const chosen = skills.find(({ name }) => name === edit);
  if (edit !== undefined && !chosen) notFound();

  return (
    <>
      <SettingsHeader
        current="/admin/settings"
        title={`Prism can find ${skills.length} skills`}
        summary="A skill that isn't on this list is never found in a resume, so add what companies ask for."
      />
      {chosen ? (
        <EditSkillForm skill={chosen} />
      ) : add !== undefined ? (
        <AddSkillForm skills={skills.map(({ name, label }) => ({ name, label }))} />
      ) : (
        <SkillTable skills={skills} />
      )}
    </>
  );
}
