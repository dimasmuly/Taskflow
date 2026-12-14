"use client";

import { useSyncExternalStore } from "react";
import { getTracker } from "./index";
import type { LogEntry } from "./tracker";

const STORAGE_KEY = "tf_tracking_debug";
const PANEL_KEY = "tf_tracking_debug_panel";
const CHANGE_EVENT = "taskflow:tracking-debug";

function isEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_TRACKING_DEBUG === "true") return true;
  const param = new URLSearchParams(window.location.search).get("debug_tracking");
  if (param !== null) localStorage.setItem(STORAGE_KEY, param === "0" ? "0" : "1");
  return localStorage.getItem(STORAGE_KEY) === "1";
}

/** Turns the debugger on or off; `expanded` opens the panel rather than the pill. */
export function setTrackingDebug(on: boolean, expanded = on): void {
  localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
  localStorage.setItem(PANEL_KEY, expanded ? "open" : "closed");
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function setDebugPanelExpanded(expanded: boolean): void {
  localStorage.setItem(PANEL_KEY, expanded ? "open" : "closed");
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const subscribeToggle = (cb: () => void) => {
  window.addEventListener(CHANGE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(CHANGE_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

export function useTrackingDebugEnabled(): boolean {
  return useSyncExternalStore(subscribeToggle, isEnabled, () => false);
}

/** The panel starts collapsed to a small pill so it never hides the page. */
export function useDebugPanelExpanded(): boolean {
  return useSyncExternalStore(
    subscribeToggle,
    () => localStorage.getItem(PANEL_KEY) === "open",
    () => false,
  );
}

const EMPTY: LogEntry[] = [];

export function useTrackerLog(): LogEntry[] {
  return useSyncExternalStore(
    (cb) => getTracker().subscribe(cb),
    () => getTracker().getLog(),
    () => EMPTY,
  );
}
