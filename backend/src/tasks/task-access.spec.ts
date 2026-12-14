import type { AuthUser } from '../common/auth-user.js';
import { Role } from '../users/role.enum.js';
import { TaskAccess } from './task-access.js';
import { TaskStatus } from './task.enums.js';

const user = (id: string, role = Role.MEMBER): AuthUser => ({
  id,
  role,
  email: `${id}@test.dev`,
  name: id,
});

const task = {
  creatorId: 'creator',
  assigneeId: 'assignee',
  status: TaskStatus.IN_REVIEW,
};

describe('TaskAccess', () => {
  const creator = user('creator');
  const assignee = user('assignee');
  const outsider = user('outsider');
  const manager = user('manager', Role.MANAGER);
  const admin = user('admin', Role.ADMIN);

  it('lets members see only tasks they created or are assigned to', () => {
    expect(TaskAccess.canView(creator, task)).toBe(true);
    expect(TaskAccess.canView(assignee, task)).toBe(true);
    expect(TaskAccess.canView(outsider, task)).toBe(false);
    expect(TaskAccess.canView(manager, task)).toBe(true);
    expect(TaskAccess.canView(admin, task)).toBe(true);
  });

  it('reserves editing and deleting for the creator and elevated roles', () => {
    for (const check of [TaskAccess.canEdit, TaskAccess.canDelete]) {
      expect(check(creator, task)).toBe(true);
      expect(check(assignee, task)).toBe(false);
      expect(check(outsider, task)).toBe(false);
      expect(check(manager, task)).toBe(true);
      expect(check(admin, task)).toBe(true);
    }
  });

  it('lists the statuses each user may move the task to', () => {
    expect(TaskAccess.allowedStatuses(assignee, task)).toEqual([
      TaskStatus.IN_PROGRESS,
    ]);
    expect(TaskAccess.allowedStatuses(creator, task)).toEqual([
      TaskStatus.IN_PROGRESS,
      TaskStatus.DONE,
    ]);
    expect(TaskAccess.allowedStatuses(outsider, task)).toEqual([]);
  });
});
