"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { getTracker } from "@/lib/tracking";
import {
  setDebugPanelExpanded,
  setTrackingDebug,
  useDebugPanelExpanded,
  useTrackerLog,
  useTrackingDebugEnabled,
} from "@/lib/tracking/debug";
import type { DeliveryStatus } from "@/lib/tracking/tracker";
import type { Paginated, TrackedEventRecord } from "@/lib/types";
import { useAuth } from "../auth-provider";

const statusStyle: Record<DeliveryStatus, string> = {
  queued: "bg-slate-100 text-slate-600",
  sending: "bg-blue-100 text-blue-700",
  sent: "bg-emerald-100 text-emerald-700",
  failed: "bg-amber-100 text-amber-800",
  dropped: "bg-red-100 text-red-700",
};

type Verification = Record<string, "stored" | "missing">;

/**
 * On-screen event inspector. Shows every event this tab tracked with its
 * delivery status, and lets an admin cross-check against what MongoDB stored.
 * Enable with ?debug_tracking=1, from the user menu, or
 * NEXT_PUBLIC_TRACKING_DEBUG=true.
 */
export function TrackingDebugger() {
  const enabled = useTrackingDebugEnabled();
  const log = useTrackerLog();
  const { user } = useAuth();
  const open = useDebugPanelExpanded();
  const setOpen = setDebugPanelExpanded;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [verification, setVerification] = useState<Verification>({});
  const [verifyState, setVerifyState] = useState<{ loading: boolean; message?: string }>({ loading: false });

  if (!enabled) return null;
  const tracker = getTracker();
  const counts = log.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.status]: (acc[e.status] ?? 0) + 1 }), {});

  async function verify() {
    setVerifyState({ loading: true });
    try {
      await tracker.flush();
      const sessionId = tracker.sessionId();
      const res = await api<Paginated<TrackedEventRecord>>("/events", { query: { sessionId, limit: 100 } });
      const stored = new Set(res.data.map((e) => e.eventId));
      const next: Verification = {};
      let missing = 0;
      for (const entry of tracker.getLog()) {
        if (entry.event.sessionId !== sessionId) continue;
        const ok = stored.has(entry.event.eventId);
        next[entry.event.eventId] = ok ? "stored" : "missing";
        if (!ok && entry.status === "sent") missing++;
      }
      setVerification(next);
      setVerifyState({
        loading: false,
        message: missing
          ? `${missing} sent event(s) not found in the database`
          : `All ${Object.values(next).filter((v) => v === "stored").length} events tracked on this page are stored in MongoDB`,
      });
    } catch (err) {
      setVerifyState({ loading: false, message: errorMessage(err) });
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-4 z-40 inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg hover:bg-slate-800"
      >
        <span className="size-2 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
        Events · {log.length}
      </button>
    );
  }

  return (
    <section
      aria-label="Event tracking debugger"
      className="fixed inset-x-2 bottom-2 z-40 flex max-h-[60vh] flex-col overflow-hidden rounded-xl bg-white text-xs shadow-2xl ring-1 ring-slate-300 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[26rem]"
    >
      <header className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2 text-white">
        <div className="font-semibold">Event tracking debugger</div>
        <div className="flex gap-1">
          <button type="button" className="rounded px-2 py-0.5 hover:bg-white/10" onClick={() => setOpen(false)}>
            Minimise
          </button>
          <button type="button" className="rounded px-2 py-0.5 hover:bg-white/10" onClick={() => setTrackingDebug(false)}>
            Turn off
          </button>
        </div>
      </header>

      <div className="space-y-2 border-b border-slate-200 px-3 py-2 text-slate-600">
        <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 font-mono text-[11px]">
          <span className="text-slate-400">session</span>
          <span className="truncate">{tracker.sessionId()}</span>
          <span className="text-slate-400">anon id</span>
          <span className="truncate">{tracker.anonymousId()}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(statusStyle) as DeliveryStatus[]).map((s) => (
            <span key={s} className={cn("rounded px-1.5 py-0.5 font-medium", statusStyle[s])}>
              {s} {counts[s] ?? 0}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void tracker.flush()}
            className="rounded-md bg-white px-2 py-1 font-medium ring-1 ring-slate-300 hover:bg-slate-50"
          >
            Send now
          </button>
          {user?.role === "admin" ? (
            <button
              type="button"
              onClick={() => void verify()}
              disabled={verifyState.loading}
              className="rounded-md bg-indigo-600 px-2 py-1 font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {verifyState.loading ? "Checking…" : "Verify with server"}
            </button>
          ) : (
            <span className="self-center text-slate-400">Sign in as an admin to cross-check with the database.</span>
          )}
        </div>
        {verifyState.message && <p className="font-medium text-slate-700">{verifyState.message}</p>}
      </div>

      <ol className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
        {log.length === 0 && <li className="px-3 py-6 text-center text-slate-400">No events yet. Click around the app.</li>}
        {log.map((entry) => {
          const v = verification[entry.event.eventId];
          const isOpen = expanded === entry.event.eventId;
          return (
            <li key={entry.event.eventId}>
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : entry.event.eventId)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-50"
                aria-expanded={isOpen}
              >
                <span className="w-14 shrink-0 font-mono text-[10px] text-slate-400">
                  {new Date(entry.event.occurredAt).toLocaleTimeString([], { hour12: false })}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{entry.event.name}</span>
                {v && (
                  <span className={cn("font-medium", v === "stored" ? "text-emerald-600" : "text-red-600")}>
                    {v === "stored" ? "✓ stored" : "✗ missing"}
                  </span>
                )}
                <span className={cn("rounded px-1.5 py-0.5 font-medium", statusStyle[entry.status])}>
                  {entry.status}
                  {entry.duplicate ? " (dup)" : ""}
                </span>
              </button>
              {isOpen && (
                <pre className="overflow-x-auto bg-slate-50 px-3 py-2 font-mono text-[10px] leading-relaxed text-slate-700">
                  {JSON.stringify({ ...entry.event, attempts: entry.attempts, error: entry.error }, null, 2)}
                </pre>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
