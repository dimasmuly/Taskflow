import { Role, isElevated } from '../users/role.enum.js';

export enum TaskStatus {
  TODO = 'todo',
  IN_PROGRESS = 'in_progress',
  IN_REVIEW = 'in_review',
  DONE = 'done',
}

/** Declaration order matters: Postgres sorts enum values in this order. */
export enum TaskPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  URGENT = 'urgent',
}

/**
 * Task workflow. A status can only move along these edges, which keeps the
 * board honest (no jumping from "todo" straight to "done").
 */
export const STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  [TaskStatus.TODO]: [TaskStatus.IN_PROGRESS],
  [TaskStatus.IN_PROGRESS]: [TaskStatus.TODO, TaskStatus.IN_REVIEW],
  [TaskStatus.IN_REVIEW]: [TaskStatus.IN_PROGRESS, TaskStatus.DONE],
  [TaskStatus.DONE]: [TaskStatus.IN_PROGRESS],
};

export interface TransitionActor {
  id: string;
  role: Role;
}

/**
 * Returns null when the transition is allowed, otherwise the reason it is not.
 * Approving a task (in_review -> done) is reserved for the task's creator or
 * an admin/manager, so an assignee cannot sign off their own work.
 */
export function checkStatusTransition(
  from: TaskStatus,
  to: TaskStatus,
  actor: TransitionActor,
  task: { creatorId: string },
): string | null {
  if (from === to) return null;
  if (!STATUS_TRANSITIONS[from].includes(to)) {
    return `Cannot move a task from "${from}" to "${to}"`;
  }
  if (
    to === TaskStatus.DONE &&
    !isElevated(actor.role) &&
    actor.id !== task.creatorId
  ) {
    return 'Only the task creator, a manager or an admin can mark a task as done';
  }
  return null;
}
