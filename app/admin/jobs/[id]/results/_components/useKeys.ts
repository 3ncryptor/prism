"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

const SETTING = "prism.keys";
const CHANGED = "prism-keys-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(): boolean {
  try {
    return localStorage.getItem(SETTING) !== "off";
  } catch {
    // Storage can be blocked in the browser's settings.
    return true;
  }
}

/**
 * Single-letter shortcuts, and whether they are on. Speech control can press them by accident, so
 * WCAG 2.1.4 asks for a way to turn them off. Escape always works.
 */
export function useKeys(actions: Record<string, () => void>) {
  const isOn = useSyncExternalStore(subscribe, read, () => true);
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A menu or panel above the page used it already.
      if (event.defaultPrevented) return;
      const isTyping = event.target instanceof Element && event.target.closest("input:not([type=checkbox]), textarea, select");
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping || (!isOn && event.key !== "Escape")) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const action = Object.hasOwn(latest.current, key) ? latest.current[key] : undefined;
      if (!action) return;
      event.preventDefault();
      action();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOn]);

  const setIsOn = (value: boolean) => {
    try {
      localStorage.setItem(SETTING, value ? "on" : "off");
    } catch {
      return;
    }
    window.dispatchEvent(new Event(CHANGED));
  };
  return { isOn, setIsOn };
}
