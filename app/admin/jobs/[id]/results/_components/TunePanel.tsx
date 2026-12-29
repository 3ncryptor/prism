"use client";

import { useId, useState } from "react";
import { X } from "lucide-react";
import { ScoreChart } from "@/app/admin/jobs/[id]/results/_components/ScoreChart";
import { change, isSame, presets, TUNERS } from "@/app/admin/jobs/[id]/results/_components/tuners";
import type { useTuning } from "@/app/admin/jobs/[id]/results/_components/useTuning";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Slider } from "@/components/ui/Slider";
import { Message } from "@/components/ui/Status";
import { Toggle, ToggleGroup } from "@/components/ui/Toggle";
import { TUNING_LIMITS } from "@/lib/schemas/tuning";
import type { TunePreview } from "@/lib/services/tuneService";

const MAX_NAMES = 8;

interface TunePanelProps {
  tune: ReturnType<typeof useTuning>;
  isPublished: boolean;
  onClose: () => void;
  /** The run was ranked again, so the page has to load it. */
  onUsed: () => void;
}

/** The numbers behind the groups, by what they do, and what each change would bring. Nothing is saved until "Use for this job". */
export function TunePanel({ tune, isPublished, onClose, onUsed }: TunePanelProps) {
  const id = useId();
  const [isSaving, setIsSaving] = useState(false);
  const { tuning, saved, preview, error } = tune;
  const isChanged = tuning !== null && saved !== null && !isSame(tuning, saved);

  const use = async () => {
    if (!tuning) return;
    setIsSaving(true);
    const isDone = await tune.use(tuning);
    setIsSaving(false);
    if (isDone) onUsed();
  };

  return (
    <section aria-label="Tune the ranking" className="animate-fade rounded-2xl bg-sunk p-4 shadow-low">
      <div className="flex items-center justify-between gap-2">
        <h2 id="tune" tabIndex={-1} className="outline-none">
          Tune the ranking
        </h2>
        <Button look="quiet" onClick={onClose} aria-label="Close tuning" className="-mr-2">
          <X />
        </Button>
      </div>
      {error && (
        <Message tone="bad">
          {error}{" "}
          <Button look="text" onClick={tune.retry}>
            Try again
          </Button>
        </Message>
      )}
      {!tuning || !preview ? (
        !error && (
          <div className="mt-4 grid gap-2">
            <p role="status" className="text-soft">
              Loading…
            </p>
            <Skeleton className="h-20" />
            <Skeleton className="h-44" />
          </div>
        )
      ) : (
        <>
          <div className="mt-4">
            <ToggleGroup label="How strict">
              {presets(preview.usual).map((preset) => (
                <Toggle key={preset.name} isOn={isSame(tuning, preset.tuning)} onClick={() => tune.change(preset.tuning)}>
                  {preset.name}
                </Toggle>
              ))}
            </ToggleGroup>
          </div>
          <ScoreChart scores={preview.scores} tuning={preview.tuning} />
          <Effect preview={preview} />
          <div className="mt-4 grid gap-2 border-t border-line pt-4">
            {TUNERS.map(({ key, label, hint, step, show }) => (
              <div key={key}>
                <div className="flex justify-between gap-2">
                  <label htmlFor={`${id}-${key}`} className="font-medium">
                    {label}
                  </label>
                  <span aria-hidden="true" className="font-semibold tabular-nums">
                    {show(tuning[key])}
                  </span>
                </div>
                <Slider
                  id={`${id}-${key}`}
                  aria-describedby={`${id}-${key}-hint`}
                  aria-valuetext={show(tuning[key])}
                  value={tuning[key]}
                  step={step}
                  {...TUNING_LIMITS[key]}
                  onChange={(value) => tune.change(change(tuning, key, value))}
                />
                <p id={`${id}-${key}-hint`} className="text-small text-soft">
                  {hint}
                </p>
              </div>
            ))}
          </div>
          {isPublished && <p className="mt-4 text-small">Students can see these results. Hide them in Share before you use other numbers.</p>}
          <div className="mt-4 flex gap-2">
            <Button look="quiet" onClick={() => tune.change(preview.usual)} disabled={isSame(tuning, preview.usual)}>
              Reset
            </Button>
            <Button look="main" className="flex-1" onClick={use} disabled={!isChanged || isSaving || isPublished}>
              {isSaving ? "Ranking again…" : "Use for this job"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

/** Both numbers together: a wider net always finds more, and sends more weak students too. */
function Effect({ preview: { groups, comesIn, leaves, missedBefore } }: { preview: TunePreview }) {
  const good = (groups.STRONG ?? 0) + (groups.GOOD ?? 0);
  const words = [
    comesIn.length > 0 && `${comesIn.length} come${comesIn.length === 1 ? "s" : ""} in`,
    leaves.length > 0 && `${leaves.length} leave${leaves.length === 1 ? "s" : ""}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <div className="mt-4">
      <p role="status" className="flex items-center gap-2">
        <b className="text-figure leading-9 font-semibold tracking-tight tabular-nums">{good}</b>
        <span className="leading-5">
          Good or Strong
          <span className="block text-small text-soft">{words || "No change"}</span>
        </span>
      </p>
      <Names label="Comes in" names={comesIn} />
      <Names label="Leaves" names={leaves} />
      {missedBefore ? (
        <p className="mt-2 text-small">
          Good students missed before:{" "}
          <b className="font-semibold tabular-nums">
            {missedBefore.found} of {missedBefore.cases} found
          </b>
          <span className="block text-soft">Hired, or added by you, although Prism had put them below Good.</span>
        </p>
      ) : (
        <p className="mt-2 text-small text-soft">Prism has too few past results to say whether this finds more of the right students.</p>
      )}
    </div>
  );
}

function Names({ label, names }: { label: string; names: string[] }) {
  if (names.length === 0) return null;
  const more = names.length - MAX_NAMES;
  return (
    <p className="mt-2 text-small [overflow-wrap:anywhere]">
      <span className="text-soft">{label}:</span> {names.slice(0, MAX_NAMES).join(", ")}
      {more > 0 && ` and ${more} more`}
    </p>
  );
}
