"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Dialog } from "radix-ui";
import { Search } from "lucide-react";
import { useFinder } from "@/app/admin/_components/useFinder";
import type { NavItem } from "@/components/layout/NavLinks";

const MAX_STUDENTS = 8;
const GROUP = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-small [&_[cmdk-group-heading]]:text-soft";

/** Looks only at the name. The value is an address, and its letters would match by accident. */
function matchName(_value: string, typed: string, [name = ""]: string[] = []): number {
  const at = name.toLowerCase().indexOf(typed.trim().toLowerCase());
  if (at < 0) return 0;
  return at === 0 ? 1 : 0.5;
}

interface CommandMenuProps {
  pages: Pick<NavItem, "href" | "label">[];
}

/** Goes to any page, company or student. Cmd K or Ctrl K opens it. It has no animation, because it is used all day by keyboard. */
export function CommandMenu({ pages }: CommandMenuProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { companies, students, isSearching, error } = useFinder(isOpen, typed);

  useEffect(() => {
    const openWithKeys = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setIsOpen((wasOpen) => !wasOpen);
    };
    document.addEventListener("keydown", openWithKeys);
    return () => document.removeEventListener("keydown", openWithKeys);
  }, []);

  function change(willBeOpen: boolean) {
    setIsOpen(willBeOpen);
    if (!willBeOpen) setTyped("");
  }

  function goTo(href: string) {
    change(false);
    router.push(href);
  }

  return (
    <Dialog.Root open={isOpen} onOpenChange={change}>
      <Dialog.Trigger
        aria-label="Search"
        className={
          "flex min-h-(--control) items-center gap-2 rounded-lg px-2.5 text-soft transition-colors duration-150 hover:text-ink " +
          "frame:bg-(--glass) frame:shadow-low max-frame:min-w-11 max-frame:justify-center"
        }
      >
        <Search aria-hidden="true" className="size-4 max-frame:size-5" strokeWidth={1.75} />
        <span className="flex-1 text-left max-frame:hidden">Search</span>
        <kbd aria-hidden="true" className="rounded border border-line px-1 font-sans text-[0.6875rem] max-frame:hidden">
          ⌘K
        </kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/25" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[max(12px,12vh)] left-1/2 z-50 w-[min(600px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-2xl bg-float shadow-float outline-none"
        >
          <Dialog.Title className="visually-hidden">Search Prism</Dialog.Title>
          <Command label="Search Prism" loop filter={matchName}>
            <Command.Input
              value={typed}
              onValueChange={setTyped}
              maxLength={100}
              placeholder="A page, a company or a student"
              className="h-13 w-full border-b border-line bg-transparent px-4 text-[1rem] outline-none placeholder:text-soft"
            />
            <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain p-1.5">
              <Command.Empty className="px-3 py-8 text-center text-soft">
                {isSearching ? "Searching students" : (error ?? `Nothing found for "${typed.trim()}".`)}
              </Command.Empty>
              <Command.Group heading="Pages" className={GROUP}>
                {pages.map(({ href, label }) => (
                  <Item key={href} value={href} words={label} onSelect={goTo} />
                ))}
              </Command.Group>
              {companies.length > 0 && (
                <Command.Group heading="Companies" className={GROUP}>
                  {companies.map(({ id, name, openJobs }) => (
                    <Item key={id} value={`/admin/companies/${id}`} words={name} note={openJobs === 1 ? "1 open job" : `${openJobs} open jobs`} onSelect={goTo} />
                  ))}
                </Command.Group>
              )}
              {students.length > 0 && (
                <Command.Group heading="Students" className={GROUP}>
                  {students.slice(0, MAX_STUDENTS).map(({ id, name, branch }) => (
                    // The page of one student comes with feature 4.10. Until then this opens the list with only that name.
                    <Item key={id} value={`/admin/students?${new URLSearchParams({ q: name })}#${id}`} words={name} note={branch} onSelect={goTo} />
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface ItemProps {
  /** The address. It also keeps two students with the same name apart. */
  value: string;
  words: string;
  note?: string | null;
  onSelect: (href: string) => void;
}

function Item({ value, words, note, onSelect }: ItemProps) {
  return (
    <Command.Item
      value={value}
      keywords={[words]}
      onSelect={() => onSelect(value)}
      className="flex min-h-9 cursor-pointer items-center gap-3 rounded-lg px-3 data-[selected=true]:bg-press max-sm:min-h-11"
    >
      <span className="min-w-0 flex-1 truncate">{words}</span>
      {note && <span className="flex-none text-small text-soft">{note}</span>}
    </Command.Item>
  );
}
