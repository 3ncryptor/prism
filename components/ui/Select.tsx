import type { ComponentProps } from "react";
import { Field, type FieldText } from "@/components/ui/Field";

/** Pass the choices as `<option>` children. */
export function Select({ label, hint, error, ...props }: ComponentProps<"select"> & FieldText) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => <select {...props} {...control} />}
    </Field>
  );
}
