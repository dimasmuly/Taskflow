"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { api, ApiError, UNAUTHORIZED_EVENT } from "@/lib/api";
import { EVENTS, track } from "@/lib/tracking";
import type { User } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { name: string; email: string; password: string }) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ME_KEY = ["auth", "me"] as const;
const PUBLIC_PATHS = ["/login", "/register"];

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const isPublic = PUBLIC_PATHS.includes(pathname);

  const { data: user, isPending } = useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await api<User>("/auth/me");
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    enabled: !isPublic,
    staleTime: 5 * 60 * 1000,
  });

  const endSession = useCallback(
    async (reason?: "expired") => {
      // Clears the httpOnly cookie, which JavaScript cannot touch itself.
      await api("/auth/logout", { method: "POST" }).catch(() => undefined);
      queryClient.clear();
      queryClient.setQueryData(ME_KEY, null);
      const next = reason === "expired" && !isPublic ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${next}`);
    },
    [isPublic, pathname, queryClient, router],
  );

  // A protected page loaded with a stale or invalid cookie.
  useEffect(() => {
    if (!isPublic && !isPending && user === null) void endSession("expired");
  }, [endSession, isPending, isPublic, user]);

  // Any API call that comes back 401 (e.g. the token expired mid-session).
  useEffect(() => {
    const onUnauthorized = () => void endSession("expired");
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [endSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: user ?? null,
      loading: !isPublic && isPending,
      async login(email, password) {
        try {
          const res = await api<{ user: User }>("/auth/login", { method: "POST", body: { email, password } });
          queryClient.setQueryData(ME_KEY, res.user);
          track(EVENTS.login, { method: "password" });
          return res.user;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) track(EVENTS.loginFailed, { reason: "invalid_credentials" });
          throw err;
        }
      },
      async register(input) {
        const res = await api<{ user: User }>("/auth/register", { method: "POST", body: input });
        queryClient.setQueryData(ME_KEY, res.user);
        track(EVENTS.signUp);
        return res.user;
      },
      async logout() {
        track(EVENTS.logout);
        await endSession();
      },
    }),
    [endSession, isPending, isPublic, queryClient, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
