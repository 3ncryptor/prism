"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Message } from "@/components/ui/Status";
import { callApi, postJson } from "@/lib/http/postJson";
import type { Question } from "@/lib/schemas/insights";

interface SavedViewsProps {
  question: Question;
  /** The name that is offered, which says what the table shows. */
  suggested: string;
  views: { id: string; name: string; href: string }[];
}

/** Tables that this person kept. A view keeps the question, so it always shows today's numbers. */
export function SavedViews({ question, suggested, views }: SavedViewsProps) {
  const router = useRouter();
  const [isNaming, setIsNaming] = useState(false);
  const [error, setError] = useState<string>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name"));
    const result = await postJson("/api/admin/insights/views", { name, question });
    if (!result.ok) return setError(result.error.fields?.name ?? result.error.message);
    setError(undefined);
    setIsNaming(false);
    router.refresh();
  }

  async function remove(id: string) {
    const result = await callApi("DELETE", `/api/admin/insights/views/${id}`);
    setError(result.ok ? undefined : result.error.message);
    router.refresh();
  }

  return (
    <section aria-label="Saved views" className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        {views.map(({ id, name, href }) => (
          <span key={id} className="inline-flex items-center rounded-full border border-line pl-4">
            <Link href={href} scroll={false} className="flex min-h-(--control) items-center text-ink">
              {name}
            </Link>
            <Button look="quiet" aria-label={`Remove the view ${name}`} onClick={() => remove(id)} className="rounded-full">
              <X aria-hidden="true" />
            </Button>
          </span>
        ))}
        {!isNaming && <Button onClick={() => setIsNaming(true)}>Save this view</Button>}
      </div>
      {isNaming && (
        <form onSubmit={save} noValidate className="flex max-w-120 flex-wrap items-end gap-2">
          <div className="flex-1">
            <Input label="Name of the view" name="name" defaultValue={suggested} maxLength={60} autoFocus />
          </div>
          <Button type="submit">Save</Button>
          <Button look="quiet" onClick={() => setIsNaming(false)}>
            Cancel
          </Button>
        </form>
      )}
      {error && <Message tone="bad">{error}</Message>}
    </section>
  );
}
