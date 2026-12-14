"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { EVENTS, getTracker, track } from "@/lib/tracking";

/** Sends a page_view on every route change and flushes the queue on exit. */
export function TrackingProvider() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (last.current === pathname) return; // Strict Mode double effects
    last.current = pathname;
    track(EVENTS.pageView);
  }, [pathname]);

  useEffect(() => {
    const tracker = getTracker();
    const onHide = () => {
      if (document.visibilityState === "hidden") tracker.flushWithBeacon();
    };
    const onPageHide = () => tracker.flushWithBeacon();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  return null;
}
