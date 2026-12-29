"use client";

import { useSyncExternalStore } from "react";
import { canInstall, install, subscribe } from "@/components/install/installPrompt";
import { Button } from "@/components/ui/Button";

type Way = "installed" | "button" | "share-menu" | "browser-menu";

function findWay(): Way {
  if (window.matchMedia("(display-mode: standalone)").matches) return "installed";
  if (canInstall()) return "button";
  // iPhones and iPads have no install button for websites. An iPad says it is a Mac, but only an iPad has touch.
  const isApple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return isApple ? "share-menu" : "browser-menu";
}

export function InstallApp() {
  const way = useSyncExternalStore(subscribe, findWay, () => "installed" as Way);
  if (way === "installed") return null;

  return (
    <section>
      <h2>Prism as an app</h2>
      {way === "button" && (
        <>
          <p className="mt-1 mb-4 text-soft">It opens from your home screen, in its own window.</p>
          <Button onClick={install}>Install Prism</Button>
        </>
      )}
      {way === "share-menu" && <p className="mt-1 text-soft">In Safari, tap Share, then Add to Home Screen.</p>}
      {way === "browser-menu" && <p className="mt-1 text-soft">Open your browser&apos;s menu and choose Install app or Add to home screen.</p>}
    </section>
  );
}
