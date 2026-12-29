import { CircleAlert, FileText, ListChecks, Mail, Play, Users, type LucideIcon } from "lucide-react";
import { todoWords } from "@/app/admin/_components/today/todoWords";
import { ButtonLink } from "@/components/ui/Button";
import { timeAgo } from "@/lib/format/timeAgo";
import type { Todo } from "@/lib/today/todo";

const ICONS: Record<Todo["kind"], LucideIcon> = {
  APPROVE_CHECKLIST: ListChecks,
  DRAFT_FAILED: CircleAlert,
  START_MATCHING: Play,
  RUN_FAILED: CircleAlert,
  SETTLE: CircleAlert,
  NEW_RESULTS: Users,
  RECORD_OUTCOMES: Mail,
  NO_RESUME: FileText,
};

/** Only what a person has to do. The longest waiting is on top. */
export function TodoList({ todo, now }: { todo: Todo[]; now: Date }) {
  return (
    <ul className="mt-5 divide-y divide-line border-y border-line">
      {todo.map((one) => {
        const { title, detail, action, href } = todoWords(one);
        const Icon = ICONS[one.kind];
        const place = one.kind === "NO_RESUME" ? null : `${one.company}, ${one.title}`;
        return (
          <li key={`${one.kind}-${href}`} className="flex items-center gap-3.5 py-3">
            <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-[10px] bg-sunk text-soft max-sm:hidden">
              <Icon className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <p className="font-medium">{title}</p>
              <p className="text-small text-soft">
                {[place, detail?.replace(/\.$/, ""), one.since && `Came ${timeAgo(one.since, now)}`].filter(Boolean).join(". ")}
              </p>
            </div>
            <ButtonLink href={href} aria-label={`${action}: ${title}${place ? `, ${place}` : ""}`}>
              {action}
            </ButtonLink>
          </li>
        );
      })}
    </ul>
  );
}
