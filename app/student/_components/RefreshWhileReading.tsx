"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 4_000;
/** Reading takes about 20 seconds. After this long it is stuck in a queue, so asking often is no use. */
const GIVE_UP_MS = 5 * 60_000;

/** Loads the page's data again until the resume is read. The page renders this only while one is being read. */
export function RefreshWhileReading() {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, EVERY_MS);
    const stop = setTimeout(() => clearInterval(timer), GIVE_UP_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [router]);

  return null;
}
