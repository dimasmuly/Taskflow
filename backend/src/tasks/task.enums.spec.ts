import { Role } from '../users/role.enum.js';
import { checkStatusTransition, TaskStatus } from './task.enums.js';

const creator = { id: 'creator', role: Role.MEMBER };
const assignee = { id: 'assignee', role: Role.MEMBER };
const manager = { id: 'manager', role: Role.MANAGER };
const task = { creatorId: 'creator' };

describe('checkStatusTransition', () => {
  it('allows moving along the workflow', () => {
    expect(
      checkStatusTransition(
        TaskStatus.TODO,
        TaskStatus.IN_PROGRESS,
        assignee,
        task,
      ),
    ).toBeNull();
    expect(
      checkStatusTransition(
        TaskStatus.IN_PROGRESS,
        TaskStatus.IN_REVIEW,
        assignee,
        task,
      ),
    ).toBeNull();
    expect(
      checkStatusTransition(
        TaskStatus.IN_REVIEW,
        TaskStatus.IN_PROGRESS,
        assignee,
        task,
      ),
    ).toBeNull();
    expect(
      checkStatusTransition(
        TaskStatus.DONE,
        TaskStatus.IN_PROGRESS,
        assignee,
        task,
      ),
    ).toBeNull();
  });

  it('treats keeping the same status as a no-op', () => {
    expect(
      checkStatusTransition(TaskStatus.DONE, TaskStatus.DONE, assignee, task),
    ).toBeNull();
  });

  it('rejects skipping steps', () => {
    expect(
      checkStatusTransition(TaskStatus.TODO, TaskStatus.DONE, manager, task),
    ).toMatch(/Cannot move/);
    expect(
      checkStatusTransition(
        TaskStatus.TODO,
        TaskStatus.IN_REVIEW,
        creator,
        task,
      ),
    ).toMatch(/Cannot move/);
  });

  it('only lets the creator or a manager/admin approve a task', () => {
    expect(
      checkStatusTransition(
        TaskStatus.IN_REVIEW,
        TaskStatus.DONE,
        assignee,
        task,
      ),
    ).toMatch(/Only the task creator/);
    expect(
      checkStatusTransition(
        TaskStatus.IN_REVIEW,
        TaskStatus.DONE,
        creator,
        task,
      ),
    ).toBeNull();
    expect(
      checkStatusTransition(
        TaskStatus.IN_REVIEW,
        TaskStatus.DONE,
        manager,
        task,
      ),
    ).toBeNull();
  });
});
