"use client";

import type { ReactNode } from "react";
import { useAuth } from "../auth-provider";
import { Card, EmptyState } from "../ui/misc";

/** UX guard only: the API enforces the same rule on every request. */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== "admin") {
    return (
      <Card>
        <EmptyState title="Admins only" description="You need the admin role to see this page." />
      </Card>
    );
  }
  return <>{children}</>;
}
