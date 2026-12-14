"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { EVENTS, track } from "@/lib/tracking";
import type { Paginated, Role, User } from "@/lib/types";
import { useAuth } from "../auth-provider";
import { Input, Select } from "../ui/field";
import { Alert, Avatar, Card, PageHeader } from "../ui/misc";
import { Pagination } from "../ui/pagination";
import { PageLoader } from "../ui/spinner";
import { useToast } from "../ui/toast";

const ROLES: Role[] = ["admin", "manager", "member"];

export function UsersAdmin() {
  const { user: me } = useAuth();
  const notify = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim());
  const [page, setPage] = useState(1);

  const users = useQuery({
    queryKey: ["users", "admin", q, page],
    queryFn: () => api<Paginated<User>>("/users", { query: { q, page, limit: 20 } }),
    placeholderData: keepPreviousData,
  });

  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => api<User>(`/users/${id}/role`, { method: "PATCH", body: { role } }),
    onSuccess: (user, { role }) => {
      track(EVENTS.userRoleChanged, { targetUserId: user.id, role });
      notify(`${user.name} is now ${role === "admin" ? "an" : "a"} ${role}`);
      void qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => notify(errorMessage(err), "error"),
  });

  return (
    <>
      <PageHeader title="Users" description="Managers and admins see every task. Only admins can change roles and view events." />
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4">
          <Input
            type="search"
            aria-label="Search users"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => (setSearch(e.target.value), setPage(1))}
            className="sm:max-w-xs"
          />
        </div>
        {users.isPending ? (
          <PageLoader />
        ) : users.isError ? (
          <div className="p-4">
            <Alert>{errorMessage(users.error)}</Alert>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {users.data.data.map((u) => (
                <li key={u.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={u.name} className="size-9 text-xs" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {u.name} {u.id === me?.id && <span className="text-xs font-normal text-slate-500">(you)</span>}
                      </p>
                      <p className="truncate text-xs text-slate-500">{u.email}</p>
                    </div>
                  </div>
                  <p className="hidden text-xs text-slate-500 md:block">Joined {u.createdAt ? formatDateTime(u.createdAt) : "—"}</p>
                  <Select
                    aria-label={`Role for ${u.name}`}
                    value={u.role}
                    disabled={u.id === me?.id || changeRole.isPending}
                    onChange={(e) => changeRole.mutate({ id: u.id, role: e.target.value as Role })}
                    className="capitalize sm:w-36"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </li>
              ))}
            </ul>
            <Pagination {...users.data.meta} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
