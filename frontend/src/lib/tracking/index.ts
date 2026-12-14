"use client";

import { Tracker } from "./tracker";

/**
 * Event names used across the app. Keeping them in one place documents what
 * is tracked and avoids typos creating new event types by accident.
 */
export const EVENTS = {
  pageView: "page_view",
  signUp: "sign_up",
  login: "login",
  loginFailed: "login_failed",
  logout: "logout",
  taskViewed: "task_viewed",
  taskCreated: "task_created",
  taskUpdated: "task_updated",
  taskStatusChanged: "task_status_changed",
  taskDeleted: "task_deleted",
  commentAdded: "comment_added",
  commentDeleted: "comment_deleted",
  searchPerformed: "search_performed",
  filterChanged: "filter_changed",
  sortChanged: "sort_changed",
  userRoleChanged: "user_role_changed",
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

let instance: Tracker | null = null;

export function getTracker(): Tracker {
  instance ??= new Tracker();
  return instance;
}

export function track(name: EventName, properties?: Record<string, unknown>) {
  if (typeof window === "undefined") return null;
  return getTracker().track(name, properties);
}
