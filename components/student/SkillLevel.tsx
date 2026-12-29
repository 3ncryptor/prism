import { cn } from "@/lib/cn";
import type { SkillLevel } from "@/lib/services/studentHomeService";

const LOOKS: Record<SkillLevel, string> = {
  SHOWN: "bg-data-2",
  LEARNING: "border border-line-strong bg-linear-to-t from-data-3 from-50% to-transparent to-50%",
  LISTED: "border border-line-strong bg-linear-to-t from-data-wait from-50% to-transparent to-50%",
  MISSING: "border border-line-strong",
};

const WORDS: Record<SkillLevel, string> = {
  SHOWN: "Your work shows it",
  LEARNING: "Still learning",
  LISTED: "Listed only",
  MISSING: "Not in your resume",
};

export function SkillSquare({ level }: { level: SkillLevel }) {
  return <i aria-hidden="true" className={cn("inline-block size-3.5 flex-none rounded", LOOKS[level])} />;
}

/** The square and its word, so the meaning never depends on colour. */
export function SkillLevelMark({ level }: { level: SkillLevel }) {
  return (
    <span className={cn("inline-flex items-center gap-2", level === "SHOWN" && "text-soft")}>
      <SkillSquare level={level} /> {WORDS[level]}
    </span>
  );
}
