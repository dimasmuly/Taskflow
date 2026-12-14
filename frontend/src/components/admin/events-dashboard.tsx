"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { getTracker } from "@/lib/tracking";
import { setTrackingDebug } from "@/lib/tracking/debug";
import type { EventStats, Paginated, TrackedEventRecord } from "@/lib/types";
import { Button } from "../ui/button";
import { Input, Select } from "../ui/field";
import { Alert, Card, EmptyState, PageHeader } from "../ui/misc";
import { Pagination } from "../ui/pagination";
import { PageLoader } from "../ui/spinner";

const RANGES = [
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
];

/** Start of the range, rounded to the minute so the query key stays stable. */
function rangeStart(days: string): string {
  const ms = Number(days) * 24 * 60 * 60 * 1000;
  return new Date(Math.floor((Date.now() - ms) / 60_000) * 60_000).toISOString();
}

export function EventsDashboard() {
  const [days, setDays] = useState("7");
  const [from, setFrom] = useState(() => rangeStart("7"));
  const [name, setName] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [page, setPage] = useState(1);
  const [live, setLive] = useState(true);

  const refetchInterval = live ? 5000 : false;
  const stats = useQuery({
    queryKey: ["events", "stats", from],
    queryFn: () => api<EventStats>("/events/stats", { query: { from } }),
    refetchInterval,
    placeholderData: keepPreviousData,
  });
  const events = useQuery({
    queryKey: ["events", "list", { from, name, sessionId, page }],
    queryFn: () =>
      api<Paginated<TrackedEventRecord>>("/events", {
        query: { from, name, sessionId: sessionId.trim(), page, limit: 15 },
      }),
    refetchInterval,
    placeholderData: keepPreviousData,
  });

  const maxByName = Math.max(1, ...(stats.data?.byName.map((b) => b.count) ?? [1]));
  const maxByDay = Math.max(1, ...(stats.data?.byDay.map((b) => b.count) ?? [1]));

  return (
    <>
      <PageHeader
        title="Event tracking"
        description="What visitors do in the app, as stored in MongoDB."
        actions={
          <>
            <Button variant="secondary" onClick={() => setTrackingDebug(true)}>
              Open debugger
            </Button>
            <Select aria-label="Time range" value={days} onChange={(e) => {
                setDays(e.target.value);
                setFrom(rangeStart(e.target.value));
                setPage(1);
              }} className="w-auto">
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </>
        }
      />

      {stats.isError && <Alert>{errorMessage(stats.error)}</Alert>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Events" value={stats.data?.total} />
        <Stat label="Sessions" value={stats.data?.uniqueSessions} />
        <Stat label="Signed-in users" value={stats.data?.uniqueUsers} />
        <Stat label="Event types" value={stats.data?.byName.length} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Events per day</h2>
          {stats.data?.byDay.length ? (
            <div className="mt-4 flex h-40 items-end gap-1" role="img" aria-label="Events per day bar chart">
              {stats.data.byDay.map((d) => (
                <div key={d.date} className="group flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.date}: ${d.count}`}>
                  <span className="text-[10px] text-slate-500 opacity-0 group-hover:opacity-100">{d.count}</span>
                  <div className="w-full rounded-t bg-indigo-500" style={{ height: `${(d.count / maxByDay) * 100}%` }} />
                  <span className="text-[10px] whitespace-nowrap text-slate-400">{d.date.slice(5)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No events in this range.</p>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">Top pages</h2>
          <ol className="mt-3 space-y-2 text-sm">
            {stats.data?.topPages.map((p) => (
              <li key={p.path} className="flex justify-between gap-3">
                <span className="truncate font-mono text-xs text-slate-700">{p.path}</span>
                <span className="text-slate-500">{p.count}</span>
              </li>
            ))}
            {stats.data && !stats.data.topPages.length && <li className="text-slate-500">No page views yet.</li>}
          </ol>
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <h2 className="text-sm font-semibold text-slate-900">By event type</h2>
        <ul className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {stats.data?.byName.map((b) => (
            <li key={b.name}>
              <button
                type="button"
                onClick={() => (setName(b.name === name ? "" : b.name), setPage(1))}
                className={cn("w-full text-left", name === b.name && "font-semibold")}
              >
                <div className="flex justify-between text-xs">
                  <span className="font-mono text-slate-700">{b.name}</span>
                  <span className="text-slate-500">{b.count}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                  <div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${(b.count / maxByName) * 100}%` }} />
                </div>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
          <h2 className="flex-1 text-sm font-semibold text-slate-900">Raw events</h2>
          <Select aria-label="Event type" value={name} onChange={(e) => (setName(e.target.value), setPage(1))} className="sm:w-48">
            <option value="">All event types</option>
            {stats.data?.byName.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </Select>
          <Input
            aria-label="Session id"
            placeholder="Session id"
            value={sessionId}
            onChange={(e) => (setSessionId(e.target.value), setPage(1))}
            className="font-mono sm:w-56"
          />
          <Button variant="secondary" onClick={() => (setSessionId(getTracker().sessionId()), setPage(1))}>
            This tab
          </Button>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} className="rounded border-slate-300" />
            Live
          </label>
        </div>
        {events.isPending ? (
          <PageLoader />
        ) : events.isError ? (
          <div className="p-4">
            <Alert>{errorMessage(events.error)}</Alert>
          </div>
        ) : events.data.data.length === 0 ? (
          <EmptyState title="No events" description="Nothing matches these filters yet." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Time</th>
                    <th className="px-4 py-2">Event</th>
                    <th className="px-4 py-2">Path</th>
                    <th className="px-4 py-2">User</th>
                    <th className="px-4 py-2">Session</th>
                    <th className="px-4 py-2">Properties</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.data.data.map((e) => (
                    <tr key={e.id} className="align-top">
                      <td className="px-4 py-2 whitespace-nowrap text-slate-600">{formatDateTime(e.occurredAt)}</td>
                      <td className="px-4 py-2 font-mono text-xs font-medium text-slate-900">{e.name}</td>
                      <td className="px-4 py-2 font-mono text-xs text-slate-600">{e.path ?? "—"}</td>
                      <td className="px-4 py-2 font-mono text-xs text-slate-500">{e.userId ? e.userId.slice(0, 8) : "anonymous"}</td>
                      <td className="px-4 py-2 font-mono text-xs text-slate-500">
                        <button type="button" className="hover:text-indigo-600" title={e.sessionId} onClick={() => (setSessionId(e.sessionId), setPage(1))}>
                          {e.sessionId.slice(0, 8)}
                        </button>
                      </td>
                      <td className="max-w-xs px-4 py-2 font-mono text-[11px] break-all text-slate-500">
                        {Object.keys(e.properties ?? {}).length ? JSON.stringify(e.properties) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination {...events.data.meta} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value?: number }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{value ?? "–"}</p>
    </Card>
  );
}
