import { Check, Plus } from "lucide-react";

interface ShortlistButtonProps {
  name: string;
  isListed: boolean;
  onToggle: () => void;
}

/** Puts a student on the shortlist from the list itself. */
export function ShortlistButton({ name, isListed, onToggle }: ShortlistButtonProps) {
  const Icon = isListed ? Check : Plus;
  return (
    <button
      type="button"
      aria-label={`Shortlist ${name}`}
      aria-pressed={isListed}
      title={isListed ? "On the shortlist" : "Add to shortlist"}
      onClick={onToggle}
      className={
        "grid size-7 flex-none place-items-center rounded-full text-soft shadow-low transition-[transform,background-color] duration-150 ease-out " +
        "hover:bg-hover hover:text-ink active:scale-95 aria-pressed:bg-good-soft aria-pressed:text-good aria-pressed:shadow-none max-sm:size-11"
      }
    >
      <Icon key={String(isListed)} aria-hidden="true" className="size-4 animate-pop" strokeWidth={2} />
    </button>
  );
}
