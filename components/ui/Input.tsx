import type { ComponentProps } from "react";
import { Field, type FieldText } from "@/components/ui/Field";

export function Input({ label, hint, error, ...props }: ComponentProps<"input"> & FieldText) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => <input {...props} {...control} />}
    </Field>
  );
}
