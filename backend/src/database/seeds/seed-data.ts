import { TaskPriority, TaskStatus } from '../../tasks/task.enums.js';
import { Role } from '../../users/role.enum.js';

export const SEED_PASSWORD = 'Password123!';

export const SEED_USERS = [
  { email: 'admin@taskflow.dev', name: 'Ada Admin', role: Role.ADMIN },
  { email: 'manager@taskflow.dev', name: 'Max Manager', role: Role.MANAGER },
  { email: 'alice@taskflow.dev', name: 'Alice Member', role: Role.MEMBER },
  { email: 'bob@taskflow.dev', name: 'Bob Member', role: Role.MEMBER },
  { email: 'carol@taskflow.dev', name: 'Carol Member', role: Role.MEMBER },
] as const;

export const TASK_TITLES = [
  'Set up CI pipeline for the web app',
  'Design onboarding email sequence',
  'Fix pagination bug on reports page',
  'Write API docs for the billing endpoints',
  'Migrate image storage to the new bucket',
  'Prepare Q1 roadmap presentation',
  'Audit npm dependencies for vulnerabilities',
  'Add dark mode to the settings page',
  'Investigate slow dashboard queries',
  'Interview candidates for the frontend role',
  'Refactor authentication middleware',
  'Create Grafana alerts for error rate',
  'Update privacy policy copy',
  'Implement CSV export for tasks',
  'Plan team offsite agenda',
  'Review accessibility of the signup form',
  'Reduce bundle size of the landing page',
  'Write unit tests for invoice calculator',
  'Clean up stale feature flags',
  'Translate the help center into Indonesian',
  'Load test the events ingestion endpoint',
  'Set up staging database backups',
  'Redesign the mobile navigation',
  'Document the incident response process',
  'Upgrade Node.js to the latest LTS',
  'Add rate limiting to public APIs',
  'Collect feedback from beta customers',
  'Fix timezone handling in due dates',
  'Prototype drag-and-drop task board',
  'Rotate production API keys',
  'Optimise Postgres indexes for search',
  'Write release notes for v2.3',
  'Improve error messages on the login page',
  'Archive completed projects from 2025',
  'Integrate Slack notifications',
  'Create seed data for QA environment',
  'Benchmark MongoDB aggregation performance',
  'Polish empty states across the app',
  'Run a security review of file uploads',
  'Schedule quarterly performance reviews',
] as const;

export const DESCRIPTIONS = [
  'Acceptance criteria are in the linked spec. Ping the team channel if anything is unclear.',
  'Start with a quick spike, then write down the approach before implementing.',
  'Customer-facing: please double check copy and spacing on mobile.',
  'Blocked by nothing right now. Keep the scope small and ship iteratively.',
  'Pair with someone from the platform team for the first part.',
  '',
] as const;

export const COMMENTS = [
  'I can pick this up after the current sprint.',
  'Added a few notes to the spec, have a look when you get a chance.',
  'This is trickier than expected, the edge cases around retries need more thought.',
  'Pushed a first draft, feedback welcome.',
  'Can we bump the priority? A customer asked about it today.',
  'Done on my side, moving it to review.',
  'Looks good to me 👍',
  'Let us sync on this tomorrow morning.',
] as const;

export const STATUSES = Object.values(TaskStatus);
export const PRIORITIES = Object.values(TaskPriority);

export const EVENT_PATHS = [
  '/tasks',
  '/tasks/new',
  '/dashboard',
  '/admin/events',
  '/login',
];
