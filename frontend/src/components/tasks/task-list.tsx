import Link from "next/link";
import { cn } from "@/lib/cn";
import { formatDueDate, isOverdue, timeAgo } from "@/lib/format";
import type { Task } from "@/lib/types";
import { PriorityBadge, StatusBadge } from "../ui/badge";
import { Avatar } from "../ui/misc";

export function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ul className="divide-y divide-slate-100">
      {tasks.map((task) => {
        const overdue = isOverdue(task.dueDate, task.status);
        return (
          <li key={task.id}>
            <Link
              href={`/tasks/${task.id}`}
              className="flex flex-col gap-2 px-4 py-3.5 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-sm font-medium", task.status === "done" ? "text-slate-500 line-through" : "text-slate-900")}>
                  {task.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  by {task.creator.name} · updated {timeAgo(task.updatedAt)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-3">
                <StatusBadge status={task.status} />
                <PriorityBadge priority={task.priority} />
                <span
                  className={cn("text-xs whitespace-nowrap sm:w-32", overdue ? "font-medium text-red-600" : "text-slate-500")}
                >
                  {task.dueDate ? `${overdue ? "Overdue" : "Due"} ${formatDueDate(task.dueDate)}` : "No due date"}
                </span>
                <span className="flex items-center gap-1 text-xs text-slate-500" title={`${task.commentCount} comments`}>
                  <svg viewBox="0 0 20 20" fill="currentColor" className="size-3.5" aria-hidden="true">
                    <path fillRule="evenodd" d="M10 2c-2.236 0-4.43.18-6.57.524C1.993 2.755 1 4.014 1 5.426v5.148c0 1.413.993 2.67 2.43 2.902.848.137 1.705.248 2.57.331v3.443a.75.75 0 0 0 1.28.53l3.58-3.579a.78.78 0 0 1 .527-.224 41.202 41.202 0 0 0 5.183-.5c1.437-.232 2.43-1.49 2.43-2.903V5.426c0-1.413-.993-2.67-2.43-2.902A41.289 41.289 0 0 0 10 2Z" clipRule="evenodd" />
                  </svg>
                  {task.commentCount}
                </span>
                {task.assignee ? (
                  <Avatar name={task.assignee.name} />
                ) : (
                  <span className="inline-flex size-6 items-center justify-center rounded-full border border-dashed border-slate-300 text-[10px] text-slate-400" title="Unassigned">
                    –
                  </span>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
