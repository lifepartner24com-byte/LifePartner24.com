"use client";

import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = () => cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSidebarCollapsed(storageKey: string): [boolean, () => void] {
  const collapsed = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(storageKey) === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );

  const toggle = useCallback(() => {
    try {
      const next = window.localStorage.getItem(storageKey) !== "1";
      window.localStorage.setItem(storageKey, next ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
    listeners.forEach((l) => l());
  }, [storageKey]);

  return [collapsed, toggle];
}
