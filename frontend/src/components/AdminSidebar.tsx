"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Library,
  Camera,
  ClipboardList,
  FileText,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { clearTokens } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { SmsLogo } from "@/components/landing/SmsLogo";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  matchExact?: boolean;
};

const nav: NavItem[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, matchExact: true },
  { href: "/admin/students", label: "Students", icon: Users },
  { href: "/admin/teachers", label: "Teachers", icon: GraduationCap },
  {
    href: "/admin/courses-sections",
    label: "Courses & sections",
    icon: Library,
  },
  { href: "/admin/monitoring", label: "Live Monitor", icon: Camera },
  { href: "/admin/attendance", label: "Attendance", icon: ClipboardList },
  { href: "/admin/reports", label: "Reports", icon: FileText },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clear } = useAuthStore();

  function logout() {
    clearTokens();
    clear();
    router.push("/admin-login");
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-white/[0.07] bg-slate-950/80 shadow-[1px_0_0_rgba(255,255,255,0.04)] backdrop-blur-xl">
      <div className="flex h-[52px] items-center border-b border-white/[0.07] px-4 sm:h-[56px] sm:px-5">
        <SmsLogo />
      </div>

      <nav
        className="flex-1 space-y-0.5 overflow-y-auto p-2 sm:p-3"
        aria-label="Admin"
      >
        {nav.map(({ href, label, icon: Icon, matchExact }) => {
          const active = matchExact
            ? pathname === href
            : pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nydrax-purple/45 sm:gap-3 sm:px-3",
                active
                  ? "border border-white/[0.08] bg-white/[0.08] text-white shadow-[inset_2px_0_0_0_rgba(34,211,238,0.65)]"
                  : "text-slate-400 hover:bg-white/10 hover:text-slate-100",
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  active ? "text-cyan-300" : "text-slate-500 group-hover:text-slate-300",
                )}
              />
              {label}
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
