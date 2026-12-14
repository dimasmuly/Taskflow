import type { Metadata } from "next";
import { Suspense } from "react";
import { TasksView } from "@/components/tasks/tasks-view";
import { PageLoader } from "@/components/ui/spinner";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <TasksView />
    </Suspense>
  );
}
