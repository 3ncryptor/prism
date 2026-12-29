"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CirclePause, CirclePlay, Ellipsis, FileDown, Trash2 } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { Menu, MenuItem, MenuLine } from "@/components/ui/Menu";
import { Message } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { Result } from "@/lib/http/result";

interface ResumeMenuProps {
  id: string;
  isPublished: boolean;
  /** False until the first reading is ready. */
  canUse: boolean;
}

/** What is done rarely: stop using a resume, open its PDF, delete it. */
export function ResumeMenu({ id, isPublished, canUse }: ResumeMenuProps) {
  const router = useRouter();
  const [isAsking, setIsAsking] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/resumes/${id}`;

  async function run(call: () => Promise<Result<unknown>>, onDone: () => void) {
    setIsBusy(true);
    setError(null);
    const result = await call();
    if (result.ok) onDone();
    else setError(result.error.message);
    setIsBusy(false);
  }
  const setInUse = () => run(() => callApi("POST", `${path}/publish`, { isPublished: !isPublished }), router.refresh);
  const remove = () =>
    run(
      () => callApi("DELETE", path),
      () => router.replace("/student/resumes"),
    );

  return (
    <>
      <Menu
        trigger={
          <Button look="quiet" aria-label="More for this resume" disabled={isBusy} className="max-sm:min-w-11">
            <Ellipsis aria-hidden="true" />
          </Button>
        }
      >
        {canUse && (
          <MenuItem onSelect={setInUse}>
            {isPublished ? <CirclePause aria-hidden="true" /> : <CirclePlay aria-hidden="true" />}
            {isPublished ? "Stop using" : "Use this resume"}
          </MenuItem>
        )}
        <MenuItem asChild>
          <a href={`${path}/file`} target="_blank" rel="noreferrer">
            <FileDown aria-hidden="true" /> Open the PDF
          </a>
        </MenuItem>
        <MenuLine />
        <MenuItem onSelect={() => setIsAsking(true)} className="text-bad [&_svg]:text-bad">
          <Trash2 aria-hidden="true" /> Delete
        </MenuItem>
      </Menu>
      {error && !isAsking && <Message tone="bad">{error}</Message>}
      <AlertDialog.Root open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-40 animate-fade bg-shade" />
          <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(420px,calc(100vw-32px))] -translate-1/2 rounded-2xl bg-float p-6 shadow-float">
            <AlertDialog.Title>Delete this resume?</AlertDialog.Title>
            <AlertDialog.Description className="mt-1 text-soft">
              The file and everything Prism read from it are removed. This can&apos;t be undone.
            </AlertDialog.Description>
            {error && <Message tone="bad">{error}</Message>}
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button>Keep it</Button>
              </AlertDialog.Cancel>
              <Button look="main" onClick={remove} disabled={isBusy}>
                {isBusy ? "Deleting…" : "Yes, delete it"}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
