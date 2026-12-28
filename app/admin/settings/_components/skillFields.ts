/** "k8s, kube" as the officer types it. */
export function readAliases(typed: string): string[] {
  return typed
    .split(",")
    .map((alias) => alias.trim())
    .filter(Boolean);
}

/** A list answers with "aliases.2" for one wrong value. The form has one box for all of them. */
export function errorFor(name: string, fields: Record<string, string> | undefined): string | undefined {
  const key = Object.keys(fields ?? {}).find((field) => field === name || field.startsWith(`${name}.`));
  return key && fields?.[key];
}
