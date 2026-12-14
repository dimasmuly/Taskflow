"use client";

import type { Task, TaskStatus } from "@/lib/types";
import { Button } from "../ui/button";

/** Verb for each workflow move, so buttons read as actions, not states. */
export function transitionLabel(from: TaskStatus, to: TaskStatus): string {
  if (to === "in_progress") return from === "todo" ? "Start work" : from === "done" ? "Reopen" : "Request changes";
  if (to === "in_review") return "Send to review";
  if (to === "done") return "Approve & complete";
  return "Move back to To do";
}

interface StatusActionsProps {
  task: Task;
  pending: boolean;
  onChange: (status: TaskStatus) => void;
}

export function StatusActions({ task, pending, onChange }: StatusActionsProps) {
  const allowed = task.permissions.allowedStatuses;
  if (!allowed.length) return <p className="text-sm text-slate-500">You cannot change this task’s status.</p>;
  const forward: TaskStatus[] = ["in_progress", "in_review", "done"];
  return (
    <div className="flex flex-wrap gap-2">
      {allowed.map((to) => {
        const primary = forward.indexOf(to) > forward.indexOf(task.status) && task.status !== "done";
        return (
          <Button key={to} size="sm" variant={primary ? "primary" : "secondary"} disabled={pending} onClick={() => onChange(to)}>
            {transitionLabel(task.status, to)}
          </Button>
        );
      })}
      {task.status === "in_review" && !allowed.includes("done") && (
        <p className="basis-full text-xs text-slate-500">Waiting for the creator or a manager to approve.</p>
      )}
    </div>
  );
}
