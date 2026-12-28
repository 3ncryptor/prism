"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 4_000;
/** Reading takes about 20 seconds. After this long it is stuck in a queue, so asking often is no use. */
const GIVE_UP_MS = 5 * 60_000;

/** Loads the page again until Prism has read the file. The page renders this only while one is being read. */
export function RefreshWhileReading({ everyMs = EVERY_MS, giveUpMs = GIVE_UP_MS }: { everyMs?: number; giveUpMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, everyMs);
    const stop = setTimeout(() => clearInterval(timer), giveUpMs);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [router, everyMs, giveUpMs]);

  return null;
}
