"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Camera,
  ClipboardList,
  FileText,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { clearTokens } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { openBackupPasswordModal } from "@/components/portal/openBackupPasswordModal";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  /** If true, only exact pathname matches (avoids /portal matching /portal/my-attendance). */
  matchExact?: boolean;
};

const adminNav: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, matchExact: true },
  { href: "/dashboard/students", label: "Students", icon: Users },
  { href: "/dashboard/teachers", label: "Teachers", icon: GraduationCap, adminOnly: true },
  { href: "/dashboard/monitoring", label: "Live Monitor", icon: Camera },
  { href: "/dashboard/attendance", label: "Attendance", icon: ClipboardList },
  { href: "/dashboard/reports", label: "Reports", icon: FileText },
];

const teacherNav: NavItem[] = [
  { href: "/portal", label: "Overview", icon: LayoutDashboard, matchExact: true },
  { href: "/portal/monitoring", label: "Live Monitor", icon: Camera },
  { href: "/portal/attendance", label: "Attendance", icon: ClipboardList },
  { href: "/portal/reports", label: "Reports", icon: FileText },
];

const studentNav: NavItem[] = [
  { href: "/portal", label: "Home", icon: LayoutDashboard, matchExact: true },
  { href: "/portal/my-attendance", label: "My attendance", icon: ClipboardList },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clear } = useAuthStore();

  const isStudent = user?.role === "student";
  const isTeacher = user?.role === "teacher";
  const isAdmin = user?.role === "admin";
  const nav = isStudent
    ? studentNav
    : isTeacher
      ? teacherNav
      : adminNav.filter((item) => !item.adminOnly || isAdmin);

  function logout() {
    clearTokens();
    clear();
    router.push("/login");
  }

  return (
    <aside className="flex w-64 flex-col border-r bg-white dark:bg-gray-950">
      <div className="flex h-16 items-center gap-2 border-b px-6 text-lg font-bold">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">
          SM
        </span>
        Student Monitor
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {nav.map(({ href, label, icon: Icon, matchExact }) => {
          const active = matchExact
            ? pathname === href
            : pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-200"
                  : "text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-3">
        <div className="mb-2 px-3 text-xs">
          <div className="font-medium">{user?.first_name} {user?.last_name}</div>
          <div className="text-gray-500">{user?.email}</div>
          <div className="mt-1 inline-block rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-brand-700 dark:bg-brand-950 dark:text-brand-200">
            {user?.role}
          </div>
          {(user?.role === "student" || user?.role === "teacher") &&
            user.portal_password_configured === true && (
              <button
                type="button"
                onClick={() => openBackupPasswordModal()}
                className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-left text-[11px] font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Change backup password
              </button>
            )}
        </div>
        <button
          onClick={logout}
          className="btn-ghost w-full justify-start text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </aside>
  );
}
