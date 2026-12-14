import { describe, expect, it } from "vitest";
import { toQueryString } from "./api";
import { isOverdue, timeAgo } from "./format";
import { safeNext } from "./safe-redirect";
import { parseFilters } from "@/hooks/use-task-filters";
import { validateRegistration } from "@/components/auth/register-form";
import { diffTask, validateTask } from "@/components/tasks/task-form";
import type { Task } from "./types";

describe("safeNext", () => {
  it("keeps same-site paths and rejects anything else", () => {
    expect(safeNext("/tasks/123?x=1")).toBe("/tasks/123?x=1");
    expect(safeNext("https://evil.example")).toBe("/tasks");
    expect(safeNext("//evil.example")).toBe("/tasks");
    expect(safeNext("/\\evil.example")).toBe("/tasks");
    expect(safeNext(null)).toBe("/tasks");
  });
});

describe("toQueryString", () => {
  it("skips empty values and joins arrays", () => {
    expect(toQueryString({ q: "bug fix", status: ["todo", "done"], empty: "", none: undefined, page: 2 })).toBe(
      "?q=bug+fix&status=todo%2Cdone&page=2",
    );
    expect(toQueryString({})).toBe("");
  });
});

describe("parseFilters", () => {
  it("reads valid values and falls back to defaults for the rest", () => {
    expect(parseFilters(new URLSearchParams("q=api&status=done&priority=nope&scope=assigned&sort=title:asc&page=3"))).toEqual({
      q: "api",
      status: "done",
      priority: "",
      scope: "assigned",
      sort: "title:asc",
      page: 3,
    });
    expect(parseFilters(new URLSearchParams("sort=password:asc&page=-1")).sort).toBe("createdAt:desc");
  });
});

describe("format helpers", () => {
  it("flags open tasks past their due date only", () => {
    expect(isOverdue("2000-01-01", "todo")).toBe(true);
    expect(isOverdue("2000-01-01", "done")).toBe(false);
    expect(isOverdue("2999-01-01", "todo")).toBe(false);
    expect(isOverdue(null, "todo")).toBe(false);
  });

  it("describes relative times", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(timeAgo("2026-12-14T11:59:50Z", now)).toBe("just now");
    expect(timeAgo("2026-12-14T11:30:00Z", now)).toBe("30m ago");
    expect(timeAgo("2026-12-12T12:00:00Z", now)).toBe("2d ago");
  });
});

describe("form validation", () => {
  it("validates registration like the API does", () => {
    expect(validateRegistration({ name: "A", email: "nope", password: "short" })).toEqual({
      name: "Enter at least 2 characters",
      email: "Enter a valid email address",
      password: "Use at least 8 characters",
    });
    expect(validateRegistration({ name: "Jane", email: "j@x.dev", password: "abcdefgh" }).password).toMatch(/number/);
    expect(validateRegistration({ name: "Jane", email: "j@x.dev", password: "Password1" })).toEqual({});
  });

  const values = {
    title: "  Write docs  ",
    description: "",
    status: "todo" as const,
    priority: "high" as const,
    dueDate: "",
    assigneeId: "",
  };

  it("requires a task title", () => {
    expect(validateTask({ ...values, title: "   " }).title).toBe("Title is required");
    expect(validateTask(values)).toEqual({});
  });

  it("sends every field when creating and only changes when editing", () => {
    expect(diffTask(values)).toEqual({
      title: "Write docs",
      description: "",
      priority: "high",
      dueDate: null,
      assigneeId: null,
      status: "todo",
    });
    const task = {
      title: "Write docs",
      description: "",
      priority: "medium",
      dueDate: null,
      assignee: null,
    } as unknown as Task;
    expect(diffTask(values, task)).toEqual({ priority: "high" });
  });
});
