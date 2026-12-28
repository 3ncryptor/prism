"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { postJson } from "@/lib/http/postJson";

interface EmailFormProps {
  /** The route that sends the email. It answers the same whether or not the account exists. */
  sendTo: string;
  button: string;
}

/** Asks for an email address and sends a link to it. The answer takes the form's place. */
export function EmailForm({ sendTo, button }: EmailFormProps) {
  const [email, setEmail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [answer, setAnswer] = useState<{ isSent: boolean; text: string } | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setAnswer(null);
    setIsSending(true);
    const result = await postJson<{ message: string }>(sendTo, { email });
    setIsSending(false);
    setAnswer({ isSent: result.ok, text: result.ok ? result.data.message : result.error.message });
  }

  if (answer?.isSent) return <Message tone="good">{answer.text}</Message>;

  return (
    <>
      {answer && <Message tone="bad">{answer.text}</Message>}
      <form onSubmit={handleSubmit}>
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button type="submit" look="main" wide disabled={isSending}>
          {isSending ? "Sending…" : button}
        </Button>
      </form>
    </>
  );
}
