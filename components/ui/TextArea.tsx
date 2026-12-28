import type { ComponentProps } from "react";
import { Field, type FieldText } from "@/components/ui/Field";

export function TextArea({ label, hint, error, rows = 3, ...props }: ComponentProps<"textarea"> & FieldText) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => <textarea rows={rows} {...props} {...control} />}
    </Field>
  );
}
