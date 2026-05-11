"use client";

import Link from "next/link";
import { Calendar, Camera, FileText, LayoutDashboard } from "lucide-react";
import { useAuthStore } from "@/store/auth";

export default function PortalHome() {
  const user = useAuthStore((s) => s.user);
  const isTeacher = user?.role === "teacher";

  if (isTeacher) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Teacher portal</h1>
        <p className="text-sm text-gray-500">
          Welcome, {user?.first_name}. Choose where to go next — attendance data loads only when you open those screens.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <QuickLink
            href="/portal/monitoring"
            icon={Camera}
            title="Live Monitor"
            desc="Start sessions and view incidents."
          />
          <QuickLink
            href="/portal/classes"
            icon={Calendar}
            title="Schedule"
            desc="Weekly classes, rosters, and face attendance by date."
          />
          <QuickLink
            href="/portal/reports"
            icon={FileText}
            title="Reports"
            desc="Analytics and exports."
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Welcome back</h1>
      <p className="text-sm text-gray-500">
        Hello, {user?.first_name}. You&apos;re signed in — attendance numbers load only when you open{" "}
        <span className="font-medium text-gray-700 dark:text-gray-300">My attendance</span>.
      </p>

      <div className="mt-8 grid max-w-lg gap-4">
        <Link
          href="/portal/my-attendance"
          className="card flex items-center gap-4 transition-shadow hover:shadow-md"
        >
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
            <LayoutDashboard className="h-6 w-6" aria-hidden />
          </div>
          <div>
            <div className="font-semibold">My attendance</div>
            <div className="text-sm text-gray-500">
              View your summary and profile — uses attendance APIs only here.
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}

function QuickLink({
  href,
  icon: Icon,
  title,
  desc,
}: {
  href: string;
  icon: React.ElementType;
  title: string;
  desc: string;
}) {
  return (
    <Link href={href} className="card block transition-shadow hover:shadow-md">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-lg bg-brand-600 text-white">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="font-semibold">{title}</div>
          <div className="text-sm text-gray-500">{desc}</div>
        </div>
      </div>
    </Link>
  );
}
