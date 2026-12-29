"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Message, Status } from "@/components/ui/Status";
import { callApi } from "@/lib/http/postJson";
import type { GuidanceInput } from "@/lib/schemas/aiGuidance";
import type { GuidanceVersion } from "@/lib/services/aiGuidanceService";

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

interface VersionListProps {
  task: GuidanceInput["task"];
  versions: GuidanceVersion[];
  isInUse: boolean;
}

/** Going back saves the old text as a new version, so nothing is ever lost. */
export function VersionList({ task, versions, isInUse }: VersionListProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<number>();
  const [error, setError] = useState<string>();
  const [newest] = versions;

  async function handleBack({ version, text }: GuidanceVersion) {
    setError(undefined);
    setBusy(version);
    const result = await callApi("POST", "/api/admin/ai-guidance", { task, text });
    setBusy(undefined);
    if (!result.ok) return setError(result.error.message);
    router.refresh();
  }

  return (
    <>
      {error && <Message tone="bad">{error}</Message>}
      <ul className="mt-2">
        {versions.map((version) => (
          <li key={version.version} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line py-2">
            <div className="min-w-0 flex-1 basis-64">
              <p>
                <span className="font-medium">Version {version.version}</span>{" "}
                <span className="text-soft">
                  {version.by ?? "Prism"}
                  {version.at ? `, ${day.format(version.at)}` : ", the first version"}
                </span>
              </p>
              <p className="[overflow-wrap:anywhere] text-soft">{version.text || "No guidance"}</p>
            </div>
            {version === newest ? (
              <Status tone={isInUse ? "good" : "warning"}>{isInUse ? "In use" : "Left out"}</Status>
            ) : (
              version.text !== newest.text && (
                <Button look="quiet" disabled={busy !== undefined} onClick={() => void handleBack(version)}>
                  {busy === version.version ? "Going back…" : "Go back to this"}
                  <span className="sr-only">, version {version.version}</span>
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
