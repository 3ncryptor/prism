/** The first letter of a company, so a list is easier to scan. The name always stands beside it. */
export function CompanyMark({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-lg bg-selected text-small font-semibold text-accent">
      {[...name.trim()][0]?.toUpperCase()}
    </span>
  );
}
