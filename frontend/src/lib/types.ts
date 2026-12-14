export type Role = "admin" | "manager" | "member";
export type TaskStatus = "todo" | "in_progress" | "in_review" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt?: string;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  creator: UserSummary;
  assignee: UserSummary | null;
  commentCount: number;
  permissions: {
    canEdit: boolean;
    canDelete: boolean;
    allowedStatuses: TaskStatus[];
  };
  createdAt: string;
  updatedAt: string;
}

export interface TaskSummary {
  total: number;
  byStatus: Record<TaskStatus, number>;
  overdue: number;
}

export interface Comment {
  id: string;
  taskId: string;
  body: string;
  author: UserSummary;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface TrackedEventRecord {
  id: string;
  eventId: string;
  name: string;
  userId: string | null;
  anonymousId: string;
  sessionId: string;
  path: string | null;
  referrer: string | null;
  properties: Record<string, unknown>;
  userAgent: string | null;
  occurredAt: string;
  receivedAt: string;
}

export interface EventStats {
  range: { from: string; to: string };
  total: number;
  uniqueSessions: number;
  uniqueUsers: number;
  byName: { name: string; count: number }[];
  byDay: { date: string; count: number }[];
  topPages: { path: string; count: number }[];
}

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const STATUSES = Object.keys(STATUS_LABELS) as TaskStatus[];
export const PRIORITIES = Object.keys(PRIORITY_LABELS) as TaskPriority[];
