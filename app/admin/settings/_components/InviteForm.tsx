"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";

export function InviteForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSentTo(undefined);
    setError(undefined);
    setIsSending(true);
    const result = await callApi<{ email: string }>("POST", "/api/admin/officers", { email: email.trim() });
    setIsSending(false);
    if (!result.ok) return setError(result.error.fields?.email ?? result.error.message);
    setSentTo(result.data.email);
    setEmail("");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Input
        label="Invite someone to the placement team"
        type="email"
        autoComplete="off"
        hint="They get a link and choose their own password. Nobody can join the team without one."
        value={email}
        error={error}
        onChange={(event) => setEmail(event.target.value)}
      />
      {sentTo && <Message tone="good">Invitation sent to {sentTo}.</Message>}
      <FormActions>
        <Button type="submit" look="main" disabled={isSending}>
          {isSending ? "Sending…" : "Send invitation"}
        </Button>
      </FormActions>
    </form>
  );
}
