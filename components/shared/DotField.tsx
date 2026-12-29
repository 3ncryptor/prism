import type { CSSProperties, ReactNode } from "react";
import { FIELD, layoutDots, MAX_DOTS, SMALL_FIELD } from "@/components/shared/dotLayout";
import { cn } from "@/lib/cn";

export interface DotGroup {
  key: string;
  size: number;
  /** A colour of app/globals.css, such as "var(--data-1)". */
  color: string;
  /** The words above the dots. */
  label: ReactNode;
}

interface DotFieldProps {
  groups: DotGroup[];
  /** The others fade. */
  current?: string;
  /** The labels must do the same, because the keyboard and screen readers skip the dots. */
  onPick?: (key: string) => void;
  /** For a narrow column: fewer dots in a row, and never a bar unless there are too many. */
  isSmall?: boolean;
}

/**
 * One dot per student, group beside group. When the numbers change, the dots travel to their new group.
 * On a phone, dots would be too small to see, so a bar shows the shares.
 */
export function DotField({ groups, current, onPick, isSmall = false }: DotFieldProps) {
  const field = isSmall ? SMALL_FIELD : FIELD;
  const total = groups.reduce((sum, { size }) => sum + size, 0);
  const isDrawn = total > 0 && total <= MAX_DOTS;
  const { radius, height, lefts, dots } = layoutDots(isDrawn ? groups.map(({ size }) => size) : groups.map(() => 0), field);
  const fade = (key: string) => (current === undefined || current === key ? 1 : 0.28);

  return (
    <div className="@container">
      <div
        className={
          isSmall
            ? "relative h-5"
            : "@min-[600px]:relative @min-[600px]:h-16 @min-[760px]:h-12 @max-[600px]:grid @max-[600px]:grid-cols-3 @max-[600px]:gap-x-3 @max-[600px]:gap-y-2.5"
        }
      >
        {groups.map(({ key, label }, index) => (
          <div
            key={key}
            className={cn(
              "left-(--left) transition-[left] duration-400 ease-in-out",
              isSmall ? "absolute top-0" : "@min-[600px]:absolute @min-[600px]:top-0",
            )}
            style={{ "--left": `${(100 * lefts[index]) / field.width}%` } as CSSProperties}
          >
            {label}
          </div>
        ))}
      </div>
      {isDrawn && (
        <svg aria-hidden="true" viewBox={`0 0 ${field.width} ${height}`} className={cn("mt-1.5 w-full", !isSmall && "hidden @min-[600px]:block")}>
          {dots.map(({ group, x, y }, index) => (
            <circle
              key={index}
              r={radius}
              onClick={onPick && (() => onPick(groups[group].key))}
              className={cn("transition-[transform,fill,opacity] duration-400 ease-in-out", onPick && "cursor-pointer")}
              style={{ transform: `translate(${x}px, ${y}px)`, fill: groups[group].color, opacity: fade(groups[group].key) }}
            />
          ))}
        </svg>
      )}
      {total > 0 && (
        <div
          aria-hidden="true"
          className={cn("mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full", isDrawn && (isSmall ? "hidden" : "@min-[600px]:hidden"))}
        >
          {groups
            .filter(({ size }) => size > 0)
            .map(({ key, size, color }) => (
              <div
                key={key}
                onClick={onPick && (() => onPick(key))}
                className="min-w-1 transition-[flex-grow,opacity] duration-400 ease-in-out"
                style={{ flexGrow: size, background: color, opacity: fade(key) }}
              />
            ))}
        </div>
      )}
    </div>
  );
}
