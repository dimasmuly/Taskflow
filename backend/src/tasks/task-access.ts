import type { AuthUser } from '../common/auth-user.js';
import { isElevated } from '../users/role.enum.js';
import { checkStatusTransition, TaskStatus } from './task.enums.js';

type TaskRef = {
  creatorId: string;
  assigneeId: string | null;
  status: TaskStatus;
};

/**
 * Task access rules, in one place so the service, the API response and the
 * tests all agree.
 *
 * | Action                         | Member                    | Manager / Admin |
 * |--------------------------------|---------------------------|-----------------|
 * | view, comment                  | creator or assignee       | any task        |
 * | change status (workflow)       | creator or assignee       | any task        |
 * | edit fields, reassign          | creator                   | any task        |
 * | delete                         | creator                   | any task        |
 */
export const TaskAccess = {
  canView: (user: AuthUser, task: TaskRef): boolean => {
    return (
      isElevated(user.role) ||
      task.creatorId === user.id ||
      task.assigneeId === user.id
    );
  },

  canEdit: (user: AuthUser, task: TaskRef): boolean => {
    return isElevated(user.role) || task.creatorId === user.id;
  },

  canDelete: (user: AuthUser, task: TaskRef): boolean => {
    return isElevated(user.role) || task.creatorId === user.id;
  },

  allowedStatuses: (user: AuthUser, task: TaskRef): TaskStatus[] => {
    if (!TaskAccess.canView(user, task)) return [];
    return Object.values(TaskStatus).filter(
      (to) =>
        to !== task.status &&
        checkStatusTransition(task.status, to, user, task) === null,
    );
  },
};
