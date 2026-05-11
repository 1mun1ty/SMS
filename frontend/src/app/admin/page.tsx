"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  GraduationCap,
  Camera,
  ClipboardList,
  Activity,
} from "lucide-react";
import { api } from "@/lib/api";
import type { DashboardStats } from "@/lib/types";

export default function AdminOverviewPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["admin-dashboard-stats"],
    queryFn: async () => {
      const { data } = await api.get<DashboardStats>("/reports/dashboard/");
      return data;
    },
  });

  return (
    <div>
      <h1 className="text-2xl font-bold">Overview</h1>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        Institution-wide counts and quick links.
      </p>

      {isLoading ? (
        <p className="mt-8 text-sm text-gray-500">Loading statistics…</p>
      ) : data ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            title="Students"
            value={data.students}
            href="/admin/students"
            icon={Users}
          />
          <StatCard
            title="Monitoring sessions"
            value={data.monitoring_sessions}
            href="/admin/monitoring"
            icon={Camera}
          />
          <StatCard
            title="Detections"
            value={data.detections}
            href="/admin/monitoring"
            icon={Activity}
          />
          <StatCard
            title="Attendance records"
            value={data.attendance_records}
            href="/admin/attendance"
            icon={ClipboardList}
          />
          <div className="card p-5">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-500">
              <GraduationCap className="h-4 w-4" />
              Attendance today
            </div>
            <div className="mt-3 flex gap-4 text-sm">
              <span className="text-green-600 dark:text-green-400">
                Present {data.attendance_breakdown.present}
              </span>
              <span className="text-amber-600 dark:text-amber-400">
                Late {data.attendance_breakdown.late}
              </span>
              <span className="text-red-600 dark:text-red-400">
                Absent {data.attendance_breakdown.absent}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-8 text-sm text-gray-500">Could not load statistics.</p>
      )}

      <div className="mt-10 flex flex-wrap gap-3">
        <Link href="/admin/students/new" className="btn-primary">
          Add student
        </Link>
        <Link href="/admin/teachers/new" className="btn-secondary">
          Add teacher
        </Link>
        <Link href="/admin/monitoring" className="btn-secondary">
          Open live monitor
        </Link>
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  href,
  icon: Icon,
}: {
  title: string;
  value: number;
  href: string;
  icon: typeof Users;
}) {
  return (
    <Link
      href={href}
      className="card block border border-gray-200/80 p-5 shadow-sm transition hover:border-fuchsia-400/25 hover:shadow-[0_12px_40px_rgba(74,20,140,0.12)] dark:border-white/[0.08] dark:bg-slate-950/80 dark:hover:border-fuchsia-400/20 dark:hover:shadow-[0_12px_40px_rgba(216,27,96,0.18)]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-gray-500 dark:text-slate-400">{title}</span>
        <Icon className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
      </div>
      <div className="mt-2 text-3xl font-bold tabular-nums">{value}</div>
    </Link>
  );
}
