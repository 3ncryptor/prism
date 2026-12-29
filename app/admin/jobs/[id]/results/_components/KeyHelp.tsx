import { Button } from "@/components/ui/Button";

const KEYS = [
  ["J K", "move"],
  ["Enter", "open"],
  ["S", "shortlist"],
  ["C", "compare ticked"],
  ["/", "search"],
] as const;

/** The shortcuts of the list. Hidden on phones, which have no keyboard. */
export function KeyHelp({ isOn, onChange }: { isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <p className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-2 text-small text-soft max-sm:hidden [@media(hover:none)]:hidden">
      {isOn &&
        KEYS.map(([keys, action]) => (
          <span key={action}>
            {keys.split(" ").map((key) => (
              <kbd key={key} className="mr-1 rounded-sm border border-line-strong px-1 font-sans">
                {key}
              </kbd>
            ))}{" "}
            {action}
          </span>
        ))}
      <Button look="text" onClick={() => onChange(!isOn)}>
        {isOn ? "Turn off these keys" : "Turn on keyboard shortcuts"}
      </Button>
    </p>
  );
}
