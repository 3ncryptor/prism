import type { Profile } from "@/lib/services/profileService";

/** An empty box is null, which means unknown. Text that isn't a number stays text, so the server refuses it. */
function number(text: string): number | string | null {
  if (text === "") return null;
  const value = Number(text.replace(",", "."));
  return Number.isNaN(value) ? text : value;
}

/** What the form says, with the facts of the placement cell sent back unchanged. */
export function readFacts(form: FormData, { cgpa, branch, batch }: Profile): Record<string, unknown> {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const chosenBranch = text("branch") === "OTHER" ? text("otherBranch") : text("branch");

  return {
    cgpa: cgpa?.source === "OFFICER" ? cgpa.value : number(text("cgpa")),
    branch: branch?.source === "OFFICER" ? branch.value : chosenBranch || null,
    batch: batch?.source === "OFFICER" ? batch.value : number(text("batch")),
    phone: text("phone") || null,
    availableForPlacement: form.get("available") === "on",
  };
}
