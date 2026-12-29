import { useId, type ComponentProps, type ReactNode } from "react";

interface CheckboxProps extends Omit<ComponentProps<"input">, "type"> {
  label: string;
  hint?: ReactNode;
}

export function Checkbox({ label, hint, ...props }: CheckboxProps) {
  const id = useId();

  return (
    <div className="mt-4 flex items-start gap-2">
      <span className="flex h-5 items-center">
        <input {...props} id={id} type="checkbox" className="size-4 flex-none accent-accent" aria-describedby={hint ? `${id}-hint` : undefined} />
      </span>
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && (
          <p id={`${id}-hint`} className="mt-1 text-small text-soft">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}
