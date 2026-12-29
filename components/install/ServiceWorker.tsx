"use client";

import { useEffect } from "react";
import { watchInstallPrompt } from "@/components/install/installPrompt";

/** Makes Prism installable, and gives it a page of its own when there is no internet (public/sw.js). */
export function ServiceWorker() {
  useEffect(watchInstallPrompt, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Prism works the same without it, for example in a private window that refuses.
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  return null;
}
