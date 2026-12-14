"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { setTrackingDebug, useTrackingDebugEnabled } from "@/lib/tracking/debug";
import { useAuth } from "../auth-provider";
import { RoleBadge } from "../ui/badge";
import { Avatar } from "../ui/misc";
import { PageLoader } from "../ui/spinner";

const NAV = [
  { href: "/tasks", label: "Tasks", admin: false },
  { href: "/admin/events", label: "Events", admin: true },
  { href: "/admin/users", label: "Users", admin: true },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const debugOn = useTrackingDebugEnabled();
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the menu on outside clicks.
  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [menuOpen]);

  if (loading || !user) return <PageLoader />;
  const links = NAV.filter((n) => !n.admin || user.role === "admin");

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/tasks" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex size-7 items-center justify-center rounded-lg bg-indigo-600 text-sm text-white">T</span>
            <span className="hidden sm:inline">TaskFlow</span>
          </Link>

          <nav className="flex flex-1 items-center gap-1 overflow-x-auto" aria-label="Main">
            {links.map((link) => {
              const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap",
                    active ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="flex items-center gap-2 rounded-full p-0.5 hover:bg-slate-100 sm:rounded-md sm:px-2 sm:py-1"
            >
              <Avatar name={user.name} className="size-8 text-xs" />
              <span className="hidden text-sm font-medium text-slate-700 sm:inline">{user.name}</span>
            </button>
            {menuOpen && (
              <div role="menu" className="absolute right-0 mt-2 w-64 rounded-lg bg-white p-1 shadow-lg ring-1 ring-slate-200">
                <div className="px-3 py-2">
                  <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                  <div className="mt-1.5">
                    <RoleBadge role={user.role} />
                  </div>
                </div>
                <div className="my-1 h-px bg-slate-100" />
                <button
                  role="menuitemcheckbox"
                  aria-checked={debugOn}
                  type="button"
                  onClick={() => setTrackingDebug(!debugOn)}
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  Event debugger
                  <span className={cn("text-xs font-medium", debugOn ? "text-emerald-600" : "text-slate-400")}>
                    {debugOn ? "On" : "Off"}
                  </span>
                </button>
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => void logout()}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
