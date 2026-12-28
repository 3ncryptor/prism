"use client";

import { useState, type FormEvent } from "react";
import type { Shortlist } from "@/app/admin/jobs/[id]/results/_components/useShortlist";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import type { Group } from "@/lib/schemas/run";

const MAX_REASON = 200;

interface ShortlistControlProps {
  studentId: string;
  group: Group;
  shortlist: Shortlist;
  /** The reason field is open. The S key opens it too, so the page holds this. */
  isAsking: boolean;
  onAsk: (isAsking: boolean) => void;
}

/** Adds or removes one student. Someone Prism didn't call Strong or Good needs a reason. */
export function ShortlistControl({ studentId, group, shortlist, isAsking, onAsk }: ShortlistControlProps) {
  const [reason, setReason] = useState("");
  const [isMissing, setIsMissing] = useState(false);
  const isListed = shortlist.isListed(studentId);
  const isOverride = group !== "STRONG" && group !== "GOOD";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsMissing(!reason.trim());
    if (reason.trim() && (await shortlist.setListed(studentId, true, reason))) {
      setReason("");
      onAsk(false);
    }
  };

  if (isListed) return <Button onClick={() => shortlist.setListed(studentId, false)}>Remove from shortlist</Button>;
  if (!isOverride || !isAsking) {
    return (
      <Button look="main" onClick={() => (isOverride ? onAsk(true) : shortlist.setListed(studentId, true))}>
        Add to shortlist
      </Button>
    );
  }
  return (
    <form onSubmit={submit} noValidate>
      <Input
        label="Why do you add this student?"
        hint="One line. It stays with the shortlist."
        error={isMissing ? "Say in one line why you add this student." : undefined}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={MAX_REASON}
        autoFocus
      />
      <FormActions>
        <Button type="submit" look="main">
          Add to shortlist
        </Button>
        <Button look="text" onClick={() => onAsk(false)}>
          Cancel
        </Button>
      </FormActions>
    </form>
  );
}
