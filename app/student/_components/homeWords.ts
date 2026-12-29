import type { StudentHome } from "@/lib/services/studentHomeService";

/** The two lines at the top. The nearest thing to an offer comes first. */
export function sayWhereYouStand({ resumes, isReading, inProcess }: Pick<StudentHome, "resumes" | "isReading" | "inProcess">): {
  title: string;
  summary?: string;
} {
  if (inProcess.length > 0) {
    const companies = new Intl.ListFormat("en").format([...new Set(inProcess.map(({ company }) => company))]);
    return { title: `You're in process with ${companies}` };
  }
  const inUse = resumes.filter(({ isPublished }) => isPublished);
  if (resumes.length === 0) {
    return { title: "Start with your resume", summary: "Upload one, and Prism checks it for every open job. You also see what to fix." };
  }
  if (isReading && inUse.length === 0)
    return { title: "Prism is reading your resume", summary: "It takes about 20 seconds. You can leave this page." };
  if (inUse.length === 0)
    return { title: "No resume is in use", summary: "Companies can't be shown you until one is. Open a resume to use it again." };
  const toFix = inUse.reduce((sum, { linesToFix }) => sum + (linesToFix ?? 0), 0);
  const summary = inUse.length === 1 ? "Prism checks it for every open job." : "Prism checks them for every open job.";
  if (toFix > 0) return { title: `Your resume is in, and ${toFix} ${toFix === 1 ? "line" : "lines"} could say more`, summary };
  return { title: inUse.length === 1 ? "Your resume is in" : `Your ${inUse.length} resumes are in`, summary };
}
