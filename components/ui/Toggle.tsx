import type { ComponentProps } from "react";

interface ToggleProps extends Omit<ComponentProps<"button">, "type" | "aria-pressed"> {
  isOn: boolean;
}

const TOGGLE =
  "min-h-(--control) rounded-full border border-line px-4 transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] " +
  "enabled:hover:bg-hover aria-pressed:border-transparent aria-pressed:bg-solid aria-pressed:text-on-solid aria-pressed:hover:bg-solid disabled:cursor-default disabled:text-soft";

/** A button that stays pressed: a filter, or one choice of several. */
export function Toggle({ isOn, ...props }: ToggleProps) {
  return <button type="button" aria-pressed={isOn} className={TOGGLE} {...props} />;
}

/** Toggles that belong together. The label is only read out. */
export function ToggleGroup({ label, children }: { label: string; children: ComponentProps<"div">["children"] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  );
}
