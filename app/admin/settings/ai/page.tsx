import type { Metadata } from "next";
import Link from "next/link";
import { GuidanceForm } from "@/app/admin/settings/ai/_components/GuidanceForm";
import { inOrder, nameOfTask, reasonFor, titleOfPart, purposeOfTask } from "@/app/admin/settings/ai/_components/taskWords";
import { VersionList } from "@/app/admin/settings/ai/_components/VersionList";
import { SettingsHeader } from "@/app/admin/settings/_components/SettingsHeader";
import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { requireRole } from "@/lib/auth/guard";
import type { GuidanceInput } from "@/lib/schemas/aiGuidance";
import { listAiTasks, type AiTaskView } from "@/lib/services/aiGuidanceService";

export const metadata: Metadata = { title: "AI instructions" };

const PATH = "/admin/settings/ai";

/** Everything the AI is told. The team changes only its own guidance (D121). `?task=` chooses one. Spec: buildPlan.md section 15.1. */
export default async function AiInstructionsPage({ searchParams }: PageProps<"/admin/settings/ai">) {
  const { user } = await requireRole("ADMIN");
  const wanted = (await searchParams).task;
  const tasks = inOrder((await listAiTasks(user.id)) ?? []);
  const task = tasks.find(({ id }) => id === wanted) ?? tasks[0];

  return (
    <>
      <SettingsHeader
        current={PATH}
        title="What the AI is told, word for word"
        summary="Read every instruction, and add your own guidance to three of them. The rest protects students, so it changes only after tests."
      />
      {!task ? (
        <EmptyState title="The instructions can't be shown right now" action={<ButtonLink href={PATH}>Try again</ButtonLink>}>
          Nothing was changed or lost.
        </EmptyState>
      ) : (
        <div className="mt-8 grid gap-8 frame:grid-cols-[256px_minmax(0,1fr)] frame:gap-12">
          <TaskList tasks={tasks} current={task.id} />
          <Task key={`${task.id}-${task.versions.length}`} task={task} />
        </div>
      )}
    </>
  );
}

function TaskList({ tasks, current }: { tasks: AiTaskView[]; current: string }) {
  const groups = [
    { title: "You can guide", tasks: tasks.filter(({ canGuide }) => canGuide) },
    { title: "Read only", tasks: tasks.filter(({ canGuide }) => !canGuide) },
  ];
  return (
    <nav aria-label="AI tasks" className="grid content-start gap-4">
      {groups.map(({ title, tasks: group }) => (
        <div key={title}>
          <p className="px-2 text-small text-soft">{title}</p>
          <ul className="mt-1 grid gap-1 max-frame:flex max-frame:flex-wrap">
            {group.map(({ id }) => (
              <li key={id}>
                <Link
                  href={`${PATH}?task=${id}`}
                  aria-current={id === current ? "page" : undefined}
                  className="block rounded-lg px-2 py-2 text-ink transition-colors duration-150 hover:bg-hover hover:no-underline aria-[current]:bg-selected"
                >
                  <span className="block font-medium">{nameOfTask(id)}</span>
                  <span className="block text-small text-soft max-frame:hidden">{purposeOfTask(id)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Task({ task: { id, parts, canGuide, versions, isInUse } }: { task: AiTaskView }) {
  const [newest] = versions;
  return (
    <div className="grid content-start gap-8">
      <section>
        <h2>{nameOfTask(id)}</h2>
        {canGuide && newest ? (
          <GuidanceForm
            task={id as GuidanceInput["task"]}
            taskName={nameOfTask(id)}
            text={newest.text}
            nextVersion={newest.version + 1}
            isInUse={isInUse}
          />
        ) : (
          <p className="mt-2 text-soft">
            Read only. It was tested together with the marks and checks around it, so it changes only with a tested release.
          </p>
        )}
      </section>
      <section>
        <h2>The full instructions</h2>
        <div className="mt-2 border-t border-line">
          {parts.map(({ heading, text }, index) => (
            <details key={heading || "all"} className="border-b border-line" open={index === 0}>
              <summary className="cursor-pointer py-2">
                <span className="font-medium">{titleOfPart(heading)}</span>
                {reasonFor(heading) && <span className="ml-4 text-soft max-frame:ml-0 max-frame:block">{reasonFor(heading)}</span>}
              </summary>
              <p className={cn("mb-4 max-w-184 rounded-lg bg-sunk p-4", "[overflow-wrap:anywhere] whitespace-pre-wrap")}>{text}</p>
            </details>
          ))}
        </div>
      </section>
      {canGuide && (
        <section>
          <h2>Versions</h2>
          <VersionList task={id as GuidanceInput["task"]} versions={versions} isInUse={isInUse} />
        </section>
      )}
    </div>
  );
}
