"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { PRIORITIES, STATUSES, type TaskPriority, type TaskStatus } from "@/lib/types";
import type { TaskListParams } from "./use-tasks";

export type Scope = "all" | "assigned" | "created" | "unassigned";

export const SORT_OPTIONS = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "updatedAt:desc", label: "Recently updated" },
  { value: "dueDate:asc", label: "Due date (soonest)" },
  { value: "priority:desc", label: "Priority (highest)" },
  { value: "title:asc", label: "Title (A–Z)" },
] as const;

export interface TaskFilters {
  q: string;
  status: TaskStatus | "";
  priority: TaskPriority | "";
  scope: Scope;
  sort: string;
  page: number;
}

export const PAGE_SIZE = 10;
const DEFAULTS: TaskFilters = { q: "", status: "", priority: "", scope: "all", sort: "createdAt:desc", page: 1 };

export function parseFilters(params: URLSearchParams): TaskFilters {
  const status = params.get("status") as TaskStatus | null;
  const priority = params.get("priority") as TaskPriority | null;
  const scope = params.get("scope") as Scope | null;
  const sort = params.get("sort");
  const page = Number(params.get("page"));
  return {
    q: params.get("q") ?? "",
    status: status && STATUSES.includes(status) ? status : "",
    priority: priority && PRIORITIES.includes(priority) ? priority : "",
    scope: scope && ["all", "assigned", "created", "unassigned"].includes(scope) ? scope : "all",
    sort: sort && SORT_OPTIONS.some((o) => o.value === sort) ? sort : DEFAULTS.sort,
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** Filters live in the URL, so a filtered view can be bookmarked and shared. */
export function useTaskFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo(() => parseFilters(params), [params]);

  // router.replace is asynchronous: until the URL catches up, remember the
  // query we last wrote so quick successive changes build on each other.
  const pending = useRef<string | null>(null);
  useEffect(() => {
    if (pending.current === params.toString()) pending.current = null;
  }, [params]);

  const setFilters = useCallback(
    (patch: Partial<TaskFilters>) => {
      const current = parseFilters(new URLSearchParams(pending.current ?? window.location.search));
      // Any filter change goes back to page 1 unless the page itself changes.
      const next = { ...current, ...(patch.page === undefined ? { page: 1 } : {}), ...patch };
      const qs = new URLSearchParams();
      (Object.keys(next) as (keyof TaskFilters)[]).forEach((key) => {
        if (next[key] !== DEFAULTS[key]) qs.set(key, String(next[key]));
      });
      const query = qs.toString();
      pending.current = query;
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const apiParams = useMemo<TaskListParams>(() => {
    const [sortBy, sortOrder] = filters.sort.split(":") as [string, "asc" | "desc"];
    return {
      page: filters.page,
      limit: PAGE_SIZE,
      q: filters.q || undefined,
      status: filters.status ? [filters.status] : undefined,
      priority: filters.priority ? [filters.priority] : undefined,
      assigneeId: filters.scope === "assigned" ? "me" : filters.scope === "unassigned" ? "unassigned" : undefined,
      creatorId: filters.scope === "created" ? "me" : undefined,
      sortBy,
      sortOrder,
    };
  }, [filters]);

  const isFiltered = filters.q !== "" || filters.status !== "" || filters.priority !== "" || filters.scope !== "all";

  return { filters, setFilters, apiParams, isFiltered, reset: () => setFilters(DEFAULTS) };
}
