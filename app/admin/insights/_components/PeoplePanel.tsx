"use client";

import { createContext, useContext, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { Comparison } from "@/app/admin/insights/_components/Comparison";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { cn } from "@/lib/cn";
import type { ExplainInput, InsightFilter } from "@/lib/schemas/insights";

/** ID, name, email and branch. Rows without field names, because a page can hold 500 of them. */
export type PersonRow = [id: string, name: string, email: string, branch: string | null];

export interface PeopleOf {
  title: string;
  studentIds: string[];
  /** What the comparison leaves out, because the group was chosen by it. */
  leaveOut?: ExplainInput["leaveOut"];
  /** Their names, when the page did not bring them. */
  rows?: PersonRow[];
  /** Entries of a shortlist, when one student can be in the group more than once. */
  entryIds?: string[];
}

const PeopleContext = createContext<(people: PeopleOf) => void>(() => undefined);

interface PeopleProviderProps {
  people: PersonRow[];
  filter: InsightFilter;
  children: ReactNode;
}

/** Holds the one panel that says who is behind a number. The page behind it stays usable. */
export function PeopleProvider({ people, filter, children }: PeopleProviderProps) {
  const [shown, setShown] = useState<PeopleOf | null>(null);
  const rowOf = useMemo(() => new Map(people.map((row) => [row[0], row])), [people]);
  const rows = shown?.rows ?? (shown?.studentIds ?? []).map((id) => rowOf.get(id)).filter((row) => row !== undefined);

  return (
    <PeopleContext value={setShown}>
      {children}
      <Dialog.Root open={shown !== null} onOpenChange={(isOpen) => !isOpen && setShown(null)} modal={false}>
        <Dialog.Portal>
          {shown && (
            <Dialog.Content
              aria-describedby={undefined}
              onInteractOutside={(event) => event.preventDefault()}
              className={
                "fixed z-40 flex flex-col overflow-hidden bg-(--glass) shadow-float outline-none backdrop-blur-xl backdrop-saturate-180 " +
                "animate-pop max-frame:inset-x-0 max-frame:top-10 max-frame:bottom-0 max-frame:z-50 max-frame:rounded-t-2xl " +
                "frame:inset-y-4 frame:right-4 frame:w-100 frame:origin-top-right frame:rounded-2xl [@media(prefers-reduced-transparency:reduce)]:bg-float print:hidden"
              }
            >
              <div className="flex items-center gap-2 border-b border-line py-2 pr-2 pl-4">
                <Dialog.Title className="flex-1 text-body font-semibold">
                  {shown.title}, {rows.length} {rows.length === 1 ? "student" : "students"}
                </Dialog.Title>
                <Dialog.Close asChild>
                  <Button look="quiet" aria-label="Close">
                    <X aria-hidden="true" />
                  </Button>
                </Dialog.Close>
              </div>
              <div className="flex-1 overflow-y-auto overscroll-contain p-4" tabIndex={0} role="group" aria-label={shown.title}>
                <Comparison key={shown.title} of={shown} filter={filter} />
                <div className="flex items-baseline justify-between gap-4">
                  <h3>Who they are</h3>
                  <CopyButton
                    key={shown.title}
                    text={rows.map(([, , email]) => email).join(", ")}
                    label={rows.length === 1 ? "Copy the email" : `Copy ${rows.length} emails`}
                  />
                </div>
                <ul className="mt-2">
                  {rows.map(([id, name, , branch]) => (
                    <li key={id} className="border-b border-line">
                      <Link href={`/admin/students/${id}`} className="flex justify-between gap-4 py-2 text-ink">
                        <span className="wrap-anywhere">{name}</span>
                        <span className="text-soft">{branch ?? "No branch"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </Dialog.Content>
          )}
        </Dialog.Portal>
      </Dialog.Root>
    </PeopleContext>
  );
}

/** Opens the panel from code, for people who are fetched first. */
export const usePeoplePanel = (): ((people: PeopleOf) => void) => useContext(PeopleContext);

interface PeopleButtonProps extends ComponentProps<"button"> {
  of: PeopleOf;
}

/** A number, or a bar, that opens the students behind it. Nobody behind it: only the number. */
export function PeopleButton({ of, className, children, ...props }: PeopleButtonProps) {
  const open = useContext(PeopleContext);
  if (of.studentIds.length === 0) return <span className={className}>{children}</span>;
  return (
    <button type="button" aria-haspopup="dialog" className={cn("cursor-pointer text-left", className)} onClick={() => open(of)} {...props}>
      {children}
    </button>
  );
}

/** A number in a table. */
export function PeopleCount({ of, children }: { of: PeopleOf; children?: ReactNode }) {
  return (
    <PeopleButton
      of={of}
      className={cn("tabular-nums", of.studentIds.length > 0 && "underline decoration-line-strong underline-offset-4 hover:decoration-ink")}
      aria-label={`${of.studentIds.length}, ${of.title}`}
    >
      {children ?? of.studentIds.length}
    </PeopleButton>
  );
}
