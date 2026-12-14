/** Only allows same-site relative paths, so ?next= cannot send users elsewhere. */
export function safeNext(next: string | null | undefined, fallback = "/tasks"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
