"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import axios from "axios";
import { api, clearTokens, getAccessToken } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { User, Role } from "@/lib/types";

interface Props {
  children: React.ReactNode;
  allowedRoles?: Role[];
  /** Where to send users when they must sign in again */
  signInPath?: string;
}

export function AuthGuard({
  children,
  allowedRoles,
  signInPath = "/face-login",
}: Props) {
  const router = useRouter();
  const { user, setUser, clear } = useAuthStore();

  // Always revalidate the session against the backend on mount so a stale
  // token / stale user (e.g. after a DB reset) doesn't get us stuck.
  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      clear();
      router.replace(signInPath);
      return;
    }
    const ac = new AbortController();
    api
      .get<User>("/auth/me/", { signal: ac.signal })
      .then(({ data }) => setUser(data))
      .catch((err: unknown) => {
        if (
          axios.isCancel(err) ||
          (err as { code?: string })?.code === "ERR_CANCELED"
        ) {
          return;
        }
        clearTokens();
        clear();
        router.replace(signInPath);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signInPath]);

  useEffect(() => {
    if (user && allowedRoles && !allowedRoles.includes(user.role)) {
      router.replace(user.role === "admin" ? "/admin" : "/portal");
    }
  }, [user, allowedRoles, router]);

  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center text-sm text-gray-500">
        Loading…
      </div>
    );
  }
  return <>{children}</>;
}
