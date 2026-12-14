"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTaskFilters } from "@/hooks/use-task-filters";
import { useCreateTask, useTaskList, useTaskSummary, type TaskInput } from "@/hooks/use-tasks";
import { errorMessage } from "@/lib/api";
import { EVENTS, track } from "@/lib/tracking";
import { Button } from "../ui/button";
import { Alert, Card, EmptyState, PageHeader } from "../ui/misc";
import { Modal } from "../ui/modal";
import { Pagination } from "../ui/pagination";
import { PageLoader } from "../ui/spinner";
import { useToast } from "../ui/toast";
import { TaskFilters } from "./task-filters";
import { TaskForm } from "./task-form";
import { TaskList } from "./task-list";

export function TasksView() {
  const router = useRouter();
  const notify = useToast();
  const { filters, setFilters, apiParams, isFiltered, reset } = useTaskFilters();
  const list = useTaskList(apiParams);
  const summary = useTaskSummary();
  const createTask = useCreateTask();
  const [creating, setCreating] = useState(false);

  // One search_performed per distinct query, with how many results it found.
  const lastSearch = useRef<string | null>(null);
  useEffect(() => {
    if (!filters.q || list.isPlaceholderData || !list.data || lastSearch.current === filters.q) return;
    lastSearch.current = filters.q;
    track(EVENTS.searchPerformed, { query: filters.q.slice(0, 100), results: list.data.meta.total });
  }, [filters.q, list.data, list.isPlaceholderData]);

  async function handleCreate(input: TaskInput) {
    const task = await createTask.mutateAsync(input);
    track(EVENTS.taskCreated, {
      taskId: task.id,
      priority: task.priority,
      status: task.status,
      hasAssignee: !!task.assignee,
      hasDueDate: !!task.dueDate,
    });
    setCreating(false);
    notify("Task created");
    router.push(`/tasks/${task.id}`);
  }

  const overdue = summary.data?.overdue ?? 0;

  return (
    <>
      <PageHeader
        title="Tasks"
        description={
          overdue > 0 ? `${overdue} open task${overdue === 1 ? " is" : "s are"} past due.` : "Everything you created or that is assigned to you."
        }
        actions={
          <Button onClick={() => setCreating(true)}>
            <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden="true">
              <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
            </svg>
            New task
          </Button>
        }
      />

      <TaskFilters filters={filters} summary={summary.data} isFiltered={isFiltered} onChange={setFilters} onReset={reset} />

      <Card className="mt-4 overflow-hidden">
        {list.isPending ? (
          <PageLoader label="Loading tasks…" />
        ) : list.isError ? (
          <div className="p-4">
            <Alert>{errorMessage(list.error)}</Alert>
          </div>
        ) : list.data.data.length === 0 ? (
          isFiltered ? (
            <EmptyState
              title="No tasks match these filters"
              description="Try a different search term or clear the filters."
              action={
                <Button variant="secondary" onClick={reset}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No tasks yet"
              description="Create your first task to get started."
              action={<Button onClick={() => setCreating(true)}>New task</Button>}
            />
          )
        ) : (
          <div className={list.isPlaceholderData ? "opacity-60 transition-opacity" : undefined} aria-busy={list.isFetching}>
            <TaskList tasks={list.data.data} />
            <Pagination {...list.data.meta} onChange={(page) => setFilters({ page })} />
          </div>
        )}
      </Card>

      <Modal open={creating} onClose={() => setCreating(false)} title="New task">
        <TaskForm submitLabel="Create task" onSubmit={handleCreate} onCancel={() => setCreating(false)} />
      </Modal>
    </>
  );
}
