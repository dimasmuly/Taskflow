import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { PRIORITY_LABELS, STATUS_LABELS, type Role, type TaskPriority, type TaskStatus } from "@/lib/types";

export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        className,
      )}
    >
      {children}
    </span>
  );
}

const statusStyles: Record<TaskStatus, string> = {
  todo: "bg-slate-50 text-slate-700 ring-slate-500/20",
  in_progress: "bg-blue-50 text-blue-700 ring-blue-600/20",
  in_review: "bg-amber-50 text-amber-800 ring-amber-600/20",
  done: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
};

const statusDots: Record<TaskStatus, string> = {
  todo: "bg-slate-400",
  in_progress: "bg-blue-500",
  in_review: "bg-amber-500",
  done: "bg-emerald-500",
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <Badge className={statusStyles[status]}>
      <span className={cn("size-1.5 rounded-full", statusDots[status])} aria-hidden="true" />
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const priorityStyles: Record<TaskPriority, string> = {
  low: "bg-slate-50 text-slate-600 ring-slate-500/10",
  medium: "bg-sky-50 text-sky-700 ring-sky-600/20",
  high: "bg-orange-50 text-orange-700 ring-orange-600/20",
  urgent: "bg-red-50 text-red-700 ring-red-600/20",
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return <Badge className={priorityStyles[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
}

const roleStyles: Record<Role, string> = {
  admin: "bg-purple-50 text-purple-700 ring-purple-600/20",
  manager: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
  member: "bg-slate-50 text-slate-600 ring-slate-500/20",
};

export function RoleBadge({ role }: { role: Role }) {
  return <Badge className={cn("capitalize", roleStyles[role])}>{role}</Badge>;
}
