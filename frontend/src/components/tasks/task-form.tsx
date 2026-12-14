"use client";

import { useState, type FormEvent } from "react";
import { useUserOptions, type TaskInput } from "@/hooks/use-tasks";
import { ApiError, errorMessage } from "@/lib/api";
import { PRIORITIES, PRIORITY_LABELS, STATUS_LABELS, type Task, type TaskPriority, type TaskStatus } from "@/lib/types";
import { Button } from "../ui/button";
import { Field, Input, Select, Textarea } from "../ui/field";
import { Alert } from "../ui/misc";

interface TaskFormProps {
  task?: Task;
  submitLabel: string;
  onSubmit: (input: TaskInput) => Promise<unknown>;
  onCancel: () => void;
}

export interface TaskFormValues {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  assigneeId: string;
}

export function validateTask(values: TaskFormValues): Partial<Record<keyof TaskFormValues, string>> {
  const errors: Partial<Record<keyof TaskFormValues, string>> = {};
  if (!values.title.trim()) errors.title = "Title is required";
  else if (values.title.trim().length > 200) errors.title = "Keep the title under 200 characters";
  if (values.description.length > 10000) errors.description = "Description is too long";
  return errors;
}

/** Only sends the fields that changed, so edits never clobber concurrent ones. */
export function diffTask(values: TaskFormValues, task?: Task): TaskInput {
  const input: TaskInput = {
    title: values.title.trim(),
    description: values.description,
    priority: values.priority,
    dueDate: values.dueDate || null,
    assigneeId: values.assigneeId || null,
  };
  if (!task) return { ...input, status: values.status };
  const changed: TaskInput = {};
  if (input.title !== task.title) changed.title = input.title;
  if (input.description !== task.description) changed.description = input.description;
  if (input.priority !== task.priority) changed.priority = input.priority;
  if (input.dueDate !== task.dueDate) changed.dueDate = input.dueDate;
  if (input.assigneeId !== (task.assignee?.id ?? null)) changed.assigneeId = input.assigneeId;
  return changed;
}

export function TaskForm({ task, submitLabel, onSubmit, onCancel }: TaskFormProps) {
  const users = useUserOptions();
  const [values, setValues] = useState<TaskFormValues>({
    title: task?.title ?? "",
    description: task?.description ?? "",
    status: task?.status ?? "todo",
    priority: task?.priority ?? "medium",
    dueDate: task?.dueDate ?? "",
    assigneeId: task?.assignee?.id ?? "",
  });
  const [errors, setErrors] = useState<ReturnType<typeof validateTask>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const found = validateTask(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    const input = diffTask(values, task);
    if (task && Object.keys(input).length === 0) return onCancel();

    setSubmitting(true);
    setServerError(null);
    try {
      await onSubmit(input);
    } catch (err) {
      setServerError(err instanceof ApiError && err.details ? err.details.join(", ") : errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {serverError && <Alert>{serverError}</Alert>}
      <Field label="Title" error={errors.title}>
        {(id, describedBy) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={!!errors.title}
            value={values.title}
            onChange={(e) => set("title", e.target.value)}
            maxLength={200}
            autoFocus
            placeholder="What needs to be done?"
          />
        )}
      </Field>
      <Field label="Description" error={errors.description}>
        {(id, describedBy) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            value={values.description}
            onChange={(e) => set("description", e.target.value)}
            rows={4}
            placeholder="Add details, links or acceptance criteria"
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Priority">
          {(id) => (
            <Select id={id} value={values.priority} onChange={(e) => set("priority", e.target.value as TaskPriority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Due date">
          {(id) => <Input id={id} type="date" value={values.dueDate} onChange={(e) => set("dueDate", e.target.value)} />}
        </Field>
        <Field label="Assignee">
          {(id) => (
            <Select id={id} value={values.assigneeId} onChange={(e) => set("assigneeId", e.target.value)} disabled={users.isPending}>
              <option value="">Unassigned</option>
              {users.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {!task && (
          <Field label="Status">
            {(id) => (
              <Select id={id} value={values.status} onChange={(e) => set("status", e.target.value as TaskStatus)}>
                {(["todo", "in_progress"] as const).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
