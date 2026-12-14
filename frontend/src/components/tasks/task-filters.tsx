"use client";

import { useEffect, useRef, useState } from "react";
import { SORT_OPTIONS, type Scope, type TaskFilters as Filters } from "@/hooks/use-task-filters";
import { cn } from "@/lib/cn";
import { EVENTS, track } from "@/lib/tracking";
import { PRIORITIES, PRIORITY_LABELS, STATUSES, STATUS_LABELS, type TaskPriority, type TaskStatus, type TaskSummary } from "@/lib/types";
import { Button } from "../ui/button";
import { Input, Select } from "../ui/field";

interface Props {
  filters: Filters;
  summary?: TaskSummary;
  isFiltered: boolean;
  onChange: (patch: Partial<Filters>) => void;
  onReset: () => void;
}

const SCOPES: { value: Scope; label: string }[] = [
  { value: "all", label: "All my visible tasks" },
  { value: "assigned", label: "Assigned to me" },
  { value: "created", label: "Created by me" },
  { value: "unassigned", label: "Unassigned" },
];

export function TaskFilters({ filters, summary, isFiltered, onChange, onReset }: Props) {
  const [search, setSearch] = useState(filters.q);
  const [syncedQ, setSyncedQ] = useState(filters.q);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const typed = useRef(filters.q);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // The URL changed from elsewhere (reset, back button): show its value...
  if (filters.q !== syncedQ) {
    setSyncedQ(filters.q);
    if (filters.q !== search.trim()) setSearch(filters.q);
  }
  // ...and drop any typed search still waiting to be applied.
  useEffect(() => {
    if (filters.q !== typed.current.trim()) {
      clearTimeout(timer.current);
      typed.current = filters.q;
    }
  }, [filters.q]);

  const onSearch = (value: string) => {
    typed.current = value;
    setSearch(value);
    clearTimeout(timer.current);
    // Debounced so typing does not fire a request per keystroke.
    timer.current = setTimeout(() => onChangeRef.current({ q: value.trim() }), 350);
  };

  const change = (filter: string, patch: Partial<Filters>, value: string) => {
    onChange(patch);
    track(filter === "sort" ? EVENTS.sortChanged : EVENTS.filterChanged, { filter, value: value || "all" });
  };

  const tabs: { value: TaskStatus | ""; label: string; count?: number }[] = [
    { value: "", label: "All", count: summary?.total },
    ...STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s], count: summary?.byStatus[s] })),
  ];

  return (
    <div className="space-y-3">
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div role="tablist" aria-label="Filter by status" className="flex min-w-max gap-1 border-b border-slate-200">
          {tabs.map((tab) => {
            const active = filters.status === tab.value;
            return (
              <button
                key={tab.value || "all"}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => change("status", { status: tab.value }, tab.value)}
                className={cn(
                  "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                  active ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800",
                )}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span className={cn("rounded-full px-1.5 text-xs", active ? "bg-indigo-100" : "bg-slate-100")}>{tab.count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <svg viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" aria-hidden="true">
            <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z" clipRule="evenodd" />
          </svg>
          <Input
            type="search"
            aria-label="Search tasks"
            placeholder="Search title or description…"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            className="pl-9"
            maxLength={100}
          />
        </div>
        <Select
          aria-label="Filter by priority"
          value={filters.priority}
          onChange={(e) => change("priority", { priority: e.target.value as TaskPriority | "" }, e.target.value)}
        >
          <option value="">Any priority</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter by ownership" value={filters.scope} onChange={(e) => change("scope", { scope: e.target.value as Scope }, e.target.value)}>
          {SCOPES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
        <Select aria-label="Sort tasks" value={filters.sort} onChange={(e) => change("sort", { sort: e.target.value }, e.target.value)}>
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        {isFiltered && (
          <Button variant="ghost" onClick={onReset}>
            Clear filters
          </Button>
        )}
      </div>
    </div>
  );
}
