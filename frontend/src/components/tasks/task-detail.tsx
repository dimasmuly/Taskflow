"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useDeleteTask, useTask, useUpdateTask, type TaskInput } from "@/hooks/use-tasks";
import { ApiError, errorMessage } from "@/lib/api";
import { formatDateTime, formatDueDate, isOverdue } from "@/lib/format";
import { EVENTS, track } from "@/lib/tracking";
import type { TaskStatus } from "@/lib/types";
import { PriorityBadge, StatusBadge } from "../ui/badge";
import { Button } from "../ui/button";
import { Alert, Avatar, Card, EmptyState } from "../ui/misc";
import { Modal } from "../ui/modal";
import { PageLoader } from "../ui/spinner";
import { useToast } from "../ui/toast";
import { Comments } from "./comments";
import { StatusActions } from "./status-actions";
import { TaskForm } from "./task-form";

export function TaskDetail({ id }: { id: string }) {
  const router = useRouter();
  const notify = useToast();
  const task = useTask(id);
  const update = useUpdateTask(id);
  const remove = useDeleteTask();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const viewed = useRef(false);
  useEffect(() => {
    if (task.data && !viewed.current) {
      viewed.current = true;
      track(EVENTS.taskViewed, { taskId: id, status: task.data.status });
    }
  }, [id, task.data]);

  if (task.isPending) return <PageLoader />;
  if (task.isError) {
    const missing = task.error instanceof ApiError && task.error.status === 404;
    return (
      <Card>
        <EmptyState
          title={missing ? "Task not found" : "Could not load this task"}
          description={missing ? "It may have been deleted, or you no longer have access to it." : errorMessage(task.error)}
          action={
            <Link href="/tasks" className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
              ← Back to tasks
            </Link>
          }
        />
      </Card>
    );
  }

  const t = task.data;
  const overdue = isOverdue(t.dueDate, t.status);

  async function changeStatus(to: TaskStatus) {
    try {
      await update.mutateAsync({ status: to });
      track(EVENTS.taskStatusChanged, { taskId: id, from: t.status, to });
      notify(`Moved to ${to.replace("_", " ")}`);
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  }

  async function handleEdit(input: TaskInput) {
    await update.mutateAsync(input);
    track(EVENTS.taskUpdated, { taskId: id, fields: Object.keys(input) });
    setEditing(false);
    notify("Task updated");
  }

  async function handleDelete() {
    try {
      await remove.mutateAsync(id);
      track(EVENTS.taskDeleted, { taskId: id, status: t.status });
      notify("Task deleted");
      router.replace("/tasks");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  }

  return (
    <>
      <Link href="/tasks" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        ← Tasks
      </Link>

      <div className="mt-3 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={t.status} />
              <PriorityBadge priority={t.priority} />
              {overdue && <span className="text-xs font-medium text-red-600">Overdue</span>}
            </div>
            <h1 className="mt-3 text-xl font-semibold break-words text-slate-900 sm:text-2xl">{t.title}</h1>
            {t.description ? (
              <p className="mt-3 text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-700">{t.description}</p>
            ) : (
              <p className="mt-3 text-sm text-slate-400 italic">No description.</p>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <Comments taskId={id} />
          </Card>
        </div>

        <aside className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">Workflow</h2>
            <div className="mt-3">
              <StatusActions task={t} pending={update.isPending} onChange={changeStatus} />
            </div>
          </Card>

          <Card className="p-5">
            <dl className="space-y-3 text-sm">
              <Detail label="Assignee">
                {t.assignee ? (
                  <span className="flex items-center gap-2">
                    <Avatar name={t.assignee.name} /> {t.assignee.name}
                  </span>
                ) : (
                  <span className="text-slate-400">Unassigned</span>
                )}
              </Detail>
              <Detail label="Created by">
                <span className="flex items-center gap-2">
                  <Avatar name={t.creator.name} /> {t.creator.name}
                </span>
              </Detail>
              <Detail label="Due date">
                {t.dueDate ? (
                  <span className={overdue ? "font-medium text-red-600" : undefined}>{formatDueDate(t.dueDate)}</span>
                ) : (
                  <span className="text-slate-400">None</span>
                )}
              </Detail>
              <Detail label="Created">{formatDateTime(t.createdAt)}</Detail>
              <Detail label="Updated">{formatDateTime(t.updatedAt)}</Detail>
            </dl>
            {(t.permissions.canEdit || t.permissions.canDelete) && (
              <div className="mt-5 flex gap-2 border-t border-slate-100 pt-4">
                {t.permissions.canEdit && (
                  <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                )}
                {t.permissions.canDelete && (
                  <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setConfirmDelete(true)}>
                    Delete
                  </Button>
                )}
              </div>
            )}
          </Card>
        </aside>
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit task">
        <TaskForm task={t} submitLabel="Save changes" onSubmit={handleEdit} onCancel={() => setEditing(false)} />
      </Modal>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this task?">
        <p className="text-sm text-slate-600">
          “{t.title}” and its {t.commentCount} comment{t.commentCount === 1 ? "" : "s"} will be permanently deleted.
        </p>
        {remove.isError && (
          <div className="mt-3">
            <Alert>{errorMessage(remove.error)}</Alert>
          </div>
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button variant="danger" loading={remove.isPending} onClick={handleDelete}>
            Delete task
          </Button>
        </div>
      </Modal>
    </>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}
