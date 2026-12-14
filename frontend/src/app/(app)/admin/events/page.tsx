import type { Metadata } from "next";
import { AdminOnly } from "@/components/admin/admin-only";
import { EventsDashboard } from "@/components/admin/events-dashboard";

export const metadata: Metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <AdminOnly>
      <EventsDashboard />
    </AdminOnly>
  );
}
