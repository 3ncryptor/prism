"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Status";
import { postJson } from "@/lib/http/postJson";

interface ResendLinkProps {
  email: string;
}

/** Sends another verification email to an address the person already typed. */
export function ResendLink({ email }: ResendLinkProps) {
  const [isSending, setIsSending] = useState(false);
  const [answer, setAnswer] = useState<{ isSent: boolean; text: string } | null>(null);

  async function handleClick() {
    setIsSending(true);
    const result = await postJson<{ message: string }>("/api/auth/resend-verification", { email });
    setIsSending(false);
    setAnswer({ isSent: result.ok, text: result.ok ? result.data.message : result.error.message });
  }

  if (answer?.isSent) return <Message tone="good">{answer.text}</Message>;

  return (
    <>
      {answer && <Message tone="bad">{answer.text}</Message>}
      <Button wide onClick={handleClick} disabled={isSending}>
        {isSending ? "Sending…" : "Send a new link"}
      </Button>
    </>
  );
}
