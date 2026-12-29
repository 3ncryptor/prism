import { Skeleton } from "@/components/ui/Skeleton";

const ROWS = ["w-2/3", "w-1/2", "w-3/5", "w-2/5"];

/** Grey shapes where a page is about to be: a title, a line, then rows. Each area's loading.tsx is this. */
export function LoadingState() {
  return (
    // Shown only after a moment, because a quick page would make the shapes flash.
    <div role="status" data-loading className="animate-fade [animation-fill-mode:backwards] [animation-delay:200ms]">
      <span className="visually-hidden">Loading</span>
      <Skeleton className="h-8 w-64 max-w-full" />
      <Skeleton className="mt-2 h-4 w-40" />
      <div className="mt-8">
        {ROWS.map((width) => (
          <div key={width} className="flex items-center gap-4 border-b border-line py-4">
            <Skeleton className="size-8 flex-none rounded-lg" />
            <div className="grid flex-1 gap-2">
              <Skeleton className={`h-4 ${width}`} />
              <Skeleton className="h-2 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
