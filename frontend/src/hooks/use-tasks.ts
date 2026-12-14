"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Comment, Paginated, Task, TaskPriority, TaskStatus, TaskSummary, User } from "@/lib/types";

export interface TaskListParams {
  page: number;
  limit: number;
  q?: string;
  status?: TaskStatus[];
  priority?: TaskPriority[];
  assigneeId?: string;
  creatorId?: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
}

export interface TaskInput {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  assigneeId?: string | null;
}

export const taskKeys = {
  all: ["tasks"] as const,
  list: (params: TaskListParams) => ["tasks", "list", params] as const,
  summary: ["tasks", "summary"] as const,
  detail: (id: string) => ["tasks", "detail", id] as const,
  comments: (id: string) => ["tasks", "comments", id] as const,
};

export function useTaskList(params: TaskListParams) {
  return useQuery({
    queryKey: taskKeys.list(params),
    queryFn: ({ signal }) => api<Paginated<Task>>("/tasks", { query: { ...params }, signal }),
    placeholderData: keepPreviousData,
  });
}

export function useTaskSummary() {
  return useQuery({ queryKey: taskKeys.summary, queryFn: () => api<TaskSummary>("/tasks/summary") });
}

export function useTask(id: string) {
  return useQuery({ queryKey: taskKeys.detail(id), queryFn: () => api<Task>(`/tasks/${id}`) });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaskInput) => api<Task>("/tasks", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: taskKeys.all }),
  });
}

export function useUpdateTask(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaskInput) => api<Task>(`/tasks/${id}`, { method: "PATCH", body: input }),
    onSuccess: (task) => {
      qc.setQueryData(taskKeys.detail(id), task);
      void qc.invalidateQueries({ queryKey: ["tasks", "list"] });
      void qc.invalidateQueries({ queryKey: taskKeys.summary });
    },
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/tasks/${id}`, { method: "DELETE" }),
    // The detail query is left alone: removing it while the page that shows it
    // is still mounted would refetch a task that no longer exists.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["tasks", "list"] });
      void qc.invalidateQueries({ queryKey: taskKeys.summary });
    },
  });
}

export function useComments(taskId: string, limit: number) {
  return useQuery({
    queryKey: [...taskKeys.comments(taskId), limit],
    queryFn: () => api<Paginated<Comment>>(`/tasks/${taskId}/comments`, { query: { limit } }),
    placeholderData: keepPreviousData,
  });
}

function useCommentMutation<TVars>(taskId: string, fn: (vars: TVars) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: taskKeys.comments(taskId) });
      // Comment counts are shown on the task and in lists.
      void qc.invalidateQueries({ queryKey: taskKeys.detail(taskId) });
      void qc.invalidateQueries({ queryKey: ["tasks", "list"] });
    },
  });
}

export const useAddComment = (taskId: string) =>
  useCommentMutation(taskId, (body: string) =>
    api<Comment>(`/tasks/${taskId}/comments`, { method: "POST", body: { body } }),
  );

export const useEditComment = (taskId: string) =>
  useCommentMutation(taskId, ({ id, body }: { id: string; body: string }) =>
    api<Comment>(`/comments/${id}`, { method: "PATCH", body: { body } }),
  );

export const useDeleteComment = (taskId: string) =>
  useCommentMutation(taskId, (id: string) => api<void>(`/comments/${id}`, { method: "DELETE" }));

export function useUserOptions() {
  return useQuery({
    queryKey: ["users", "options"],
    queryFn: () => api<Paginated<User>>("/users", { query: { limit: 100 } }),
    staleTime: 5 * 60 * 1000,
    select: (res) => res.data,
  });
}
