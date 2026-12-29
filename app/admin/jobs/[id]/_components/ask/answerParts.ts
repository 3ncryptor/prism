export type Part = { kind: "TEXT"; text: string } | { kind: "STUDENT" | "PROOF"; label: string };

/** The AI writes S1 for a student and [p1] for proof. This finds them, so that names and quotes can take their place. */
export function answerParts(text: string): Part[] {
  return text
    .split(/(\bS\d+\b|\s*\[p\d+\])/)
    .filter((part) => part !== "")
    .map((part): Part => {
      const proof = /^\s*\[(p\d+)\]$/.exec(part);
      if (proof) return { kind: "PROOF", label: proof[1] };
      return /^S\d+$/.test(part) ? { kind: "STUDENT", label: part } : { kind: "TEXT", text: part };
    });
}
