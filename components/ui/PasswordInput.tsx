"use client";

import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/Button";
import { Field, type FieldText } from "@/components/ui/Field";

/** "Show" replaces a second "confirm password" box: people can read what they typed. */
export function PasswordInput({ label, hint, error, ...props }: ComponentProps<"input"> & FieldText) {
  const [isShown, setIsShown] = useState(false);

  const toggle = (
    <Button look="text" onClick={() => setIsShown(!isShown)}>
      {isShown ? "Hide" : "Show"}
      <span className="visually-hidden">&nbsp;{label.toLowerCase()}</span>
    </Button>
  );

  return (
    <Field label={label} hint={hint} error={error} action={toggle}>
      {(control) => <input {...props} {...control} type={isShown ? "text" : "password"} />}
    </Field>
  );
}
