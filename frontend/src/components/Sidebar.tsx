"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Camera,
  ClipboardList,
  FileText,
  LogOut,
  Calendar,
  Bell,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  isTeacherLiveMonitorPath,
  normalizePortalPath,
} from "@/lib/portalNav";
import { useTeacherLiveSession } from "@/components/portal/TeacherLiveSessionContext";
import { api, clearTokens } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { SmsLogo } from "@/components/landing/SmsLogo";
import { openBackupPasswordModal } from "@/components/portal/openBackupPasswordModal";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** If true, only exact pathname matches (avoids /portal matching /portal/my-attendance). */
  matchExact?: boolean;
  badge?: number;
};

const teacherNav: NavItem[] = [
  {
    href: "/portal",
    label: "Overview",
    icon: LayoutDashboard,
    matchExact: true,
  },
  { href: "/portal/classes", label: "Schedule", icon: Calendar },
  { href: "/portal/monitoring", label: "Live Monitor", icon: Camera },
  { href: "/portal/reports", label: "Reports", icon: FileText },
];

const studentNavBase: NavItem[] = [
  {
    href: "/portal",
    label: "Home",
    icon: LayoutDashboard,
    matchExact: true,
  },
  { href: "/portal/notifications", label: "Notifications", icon: Bell },
  {
    href: "/portal/my-attendance",
    label: "My attendance",
    icon: ClipboardList,
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clear } = useAuthStore();
  const { isTeacher, activeSlot } = useTeacherLiveSession();

  const isStudent = user?.role === "student";

  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: async () => {
      const { data } = await api.get<{ count: number }>(
        "/scheduling/notifications/unread_count/",
      );
      return data.count;
    },
    enabled: isStudent,
    refetchInterval: 60_000,
  });

  const nav: NavItem[] = isStudent
    ? studentNavBase.map((item) =>
        item.href === "/portal/notifications"
          ? { ...item, badge: unreadCount }
          : item,
      )
    : teacherNav;

  function logout() {
    clearTokens();
    clear();
    router.push("/portal-login");
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-white/[0.07] bg-slate-950/80 shadow-[1px_0_0_rgba(255,255,255,0.04)] backdrop-blur-xl">
      <div className="flex h-[52px] items-center border-b border-white/[0.07] px-4 sm:h-[56px] sm:px-5 [&_a]:ring-offset-slate-950">
        <SmsLogo />
      </div>

      <nav
        className="flex-1 space-y-0.5 overflow-y-auto p-2 sm:p-3"
        aria-label={isStudent ? "Student portal" : "Teacher portal"}
      >
        {nav.map(({ href, label, icon: Icon, matchExact, badge }) => {
          const path = normalizePortalPath(pathname);
          const active = matchExact
            ? path === href
            : path === href || path.startsWith(`${href}/`);
          const nudgeLiveMonitor =
            isTeacher &&
            !!activeSlot &&
            href === "/portal/monitoring" &&
            !isTeacherLiveMonitorPath(pathname);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nydrax-purple/45 sm:gap-3 sm:px-3",
                active
                  ? "border border-white/[0.08] bg-white/[0.08] text-white shadow-[inset_2px_0_0_0_rgba(34,211,238,0.65)]"
                  : "text-slate-400 hover:bg-white/10 hover:text-slate-100",
                nudgeLiveMonitor &&
                  !active &&
                  "animate-pulse border border-amber-500/45 bg-amber-500/10 text-amber-100 ring-1 ring-amber-400/35",
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  active
                    ? "text-cyan-300"
                    : "text-slate-500 group-hover:text-slate-300",
                )}
              />
              <span className="flex-1 truncate">{label}</span>
              {badge !== undefined && badge > 0 ? (
                <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white shadow-sm">
                  {badge > 99 ? "99+" : badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/[0.07] p-3">
        <div className="mb-2 rounded-lg border border-white/[0.06] bg-white/[0.04] px-3 py-2.5">
          <div className="truncate text-[13px] font-medium text-slate-100">
            {user?.first_name} {user?.last_name}
          </div>
          <div className="truncate text-xs text-slate-500">{user?.email}</div>
          <div className="mt-2 inline-flex rounded-full bg-gradient-to-r from-nydrax-purple via-nydrax-pink to-nydrax-orange px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white shadow-sm ring-1 ring-black/10">
            {user?.role}
          </div>
          {(user?.role === "student" || user?.role === "teacher") &&
            user.portal_password_configured === true && (
              <button
                type="button"
                onClick={() => openBackupPasswordModal()}
                className="mt-2 w-full rounded-md border border-white/[0.08] bg-white/[0.05] px-2 py-1.5 text-left text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                Change portal password
              </button>
            )}
        </div>
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[13px] font-medium text-slate-400 transition-colors hover:bg-white/10 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nydrax-purple/45"
        >
          <LogOut className="h-4 w-4 shrink-0 opacity-80" />
          Sign out
        </button>
      </div>
    </aside>
  );
}
