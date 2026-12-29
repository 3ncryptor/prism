"use client";

import { useId, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { cn } from "@/lib/cn";

interface FileDropProps {
  label: string;
  name: string;
  hint: string;
  error?: string;
}

/** A file field that fills its box, so a file can be dropped on it or chosen. The browser does both. */
export function FileDrop({ label, name, hint, error }: FileDropProps) {
  const id = useId();
  const [fileName, setFileName] = useState<string | null>(null);
  const [isOver, setIsOver] = useState(false);
  const Icon = fileName ? FileText : Upload;

  return (
    <div className="mt-4">
      <div
        className={cn(
          "relative grid justify-items-center gap-1 rounded-xl border border-dashed border-line-strong bg-sunk px-6 py-8 text-center transition-colors duration-150",
          "hover:bg-hover has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent",
          isOver && "border-accent bg-selected",
          error && "border-bad",
        )}
      >
        <Icon aria-hidden="true" className="size-5 text-soft" />
        <label htmlFor={id} className="mt-1 font-medium">
          {label}
        </label>
        <p className="[overflow-wrap:anywhere]">{fileName ?? "Drop it here, or choose a file"}</p>
        <p id={`${id}-hint`} className="text-small text-soft">
          {hint}
        </p>
        <input
          id={id}
          name={name}
          type="file"
          accept="application/pdf,.pdf"
          aria-describedby={cn(`${id}-hint`, error && `${id}-error`)}
          aria-invalid={error ? true : undefined}
          onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
          onDragEnter={() => setIsOver(true)}
          onDragLeave={() => setIsOver(false)}
          onDrop={() => setIsOver(false)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-small text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
