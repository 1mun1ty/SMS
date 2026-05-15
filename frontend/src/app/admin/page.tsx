"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  GraduationCap,
  Camera,
  ClipboardList,
  Activity,
  AlertTriangle,
  Bell,
  Download,
  Video,
  Clock,
  TrendingUp,
  ChevronRight,
  FileText,
  Library,
} from "lucide-react";
import { api } from "@/lib/api";
import type { AdminOverviewResponse } from "@/lib/types";

// ─── helpers ────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return n >= 1000 ? n.toLocaleString() : String(n);
}

const ACTIVITY_AVATAR: Record<string, string> = {
  attendance:
    "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
  unknown: "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300",
  face: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  enrollment: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
  session: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
};

function relTime(iso: string): string {
  const t = new Date(iso).getTime();
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 12) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

// ─── stat card ───────────────────────────────────────────────────────────────

function StatCard({
  title,
  value,
  href,
  icon: Icon,
  iconColor,
}: {
  title: string;
  value: number;
  href: string;
  icon: typeof Users;
  iconColor: string;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3 rounded-xl border border-gray-200/80 bg-white p-5 transition hover:border-gray-300 hover:shadow-md dark:border-white/[0.07] dark:bg-gray-900/60 dark:hover:border-white/[0.12]"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
          {title}
        </span>
        <span className={`rounded-lg p-1.5 ${iconColor}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="text-3xl font-semibold tabular-nums text-gray-900 dark:text-white">
        {fmt(value)}
      </div>
    </Link>
  );
}

// ─── attendance bar ──────────────────────────────────────────────────────────

function AttBar({
                  label,
                  count,
                  total,
                  color,
                  textColor,
                }: {
  label: string;
  count: number;
  total: number;
  color: string;
  textColor: string;
}) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-16 shrink-0 text-gray-500 dark:text-gray-400">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={`w-8 text-right font-medium tabular-nums ${textColor}`}>
        {count}
      </span>
      <span className="w-9 text-right text-xs text-gray-400 tabular-nums">
        {pct}%
      </span>
    </div>
  );
}

// ─── camera status row ───────────────────────────────────────────────────────

type CamStatus = "live" | "idle" | "error";

function CameraRow({
                     name,
                     location,
                     status,
                   }: {
  name: string;
  location: string;
  status: CamStatus;
}) {
  const dot: Record<CamStatus, string> = {
    live: "bg-emerald-500",
    idle: "bg-amber-400",
    error: "bg-red-500",
  };
  const badge: Record<CamStatus, string> = {
    live: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    idle: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
    error: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  };
  return (
    <div className="flex items-center gap-3 py-2 text-sm">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot[status]}`} />
      <span className="min-w-0 flex-1 truncate font-medium text-gray-800 dark:text-gray-100">
        {name}
      </span>
      <span className="text-xs text-gray-400 dark:text-gray-500">{location}</span>
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${badge[status]}`}
      >
        {status}
      </span>
    </div>
  );
}

// ─── activity item ───────────────────────────────────────────────────────────

function ActivityItem({
                        initials,
                        avatarColor,
                        text,
                        time,
                      }: {
  initials: string;
  avatarColor: string;
  text: string;
  time: string;
}) {
  return (
    <div className="flex items-start gap-3 py-2 text-sm">
      <div
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${avatarColor}`}
      >
        {initials}
      </div>
      <span className="flex-1 leading-snug text-gray-700 dark:text-gray-300">
        {text}
      </span>
      <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{time}</span>
    </div>
  );
}

// ─── section card wrapper ─────────────────────────────────────────────────────

function SectionCard({
                       title,
                       icon: Icon,
                       action,
                       children,
                     }: {
  title: string;
  icon: typeof Clock;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-gray-200/80 bg-white dark:border-white/[0.07] dark:bg-gray-900/60">
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3.5 dark:border-white/[0.06]">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-200">
          <Icon className="h-4 w-4 text-gray-400 dark:text-gray-500" />
          {title}
        </div>
        {action}
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  );
}

// ─── page ────────────────────────────────────────────────────────────────────

export default function AdminOverviewPage() {
  const { data, isLoading, isError, dataUpdatedAt } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: async () => {
      const { data } = await api.get<AdminOverviewResponse>(
        "/reports/admin-overview/",
      );
      return data;
    },
    refetchInterval: 5000,
  });

  const today = data?.attendance_today;
  const todayTotal = today?.total ?? 0;
  const cameras = data?.cameras ?? [];
  const liveCams = cameras.filter((c) => c.status === "live").length;
  const errorCams = cameras.filter((c) => c.status === "error").length;
  const activity = (data?.recent_activity ?? []).slice(0, 5);

  const synced =
    dataUpdatedAt > 0
      ? new Date(dataUpdatedAt).toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : null;

  return (
    <div className="space-y-6 pb-10">

      {/* ── Header ── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
            Overview
          </h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            Live data from your database · refreshes every 5s
            {synced ? (
              <span className="text-gray-400"> · last sync {synced}</span>
            ) : null}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/admin/monitoring/incidents"
            className="relative inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-white/[0.08] dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <Bell className="h-4 w-4" />
            Alerts
            {(data?.unknown_incidents ?? 0) > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500" />
            )}
          </Link>
          <button className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-white/[0.08] dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800">
            <Download className="h-4 w-4" />
            Export
          </button>
        </div>
      </div>

      {/* ── Stat cards ── */}
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800"
            />
          ))}
        </div>
      ) : isError || !data ? (
        <p className="text-sm text-gray-500">
          Could not load overview. Sign in as admin and ensure the API is running.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard
            title="Students"
            value={data.students}
            href="/admin/students"
            icon={Users}
            iconColor="bg-violet-100 text-violet-600 dark:bg-violet-900/40 dark:text-violet-300"
          />
          <StatCard
            title="Sessions"
            value={data.monitoring_sessions}
            href="/admin/monitoring"
            icon={Video}
            iconColor="bg-sky-100 text-sky-600 dark:bg-sky-900/40 dark:text-sky-300"
          />
          <StatCard
            title="Detections"
            value={data.detections}
            href="/admin/monitoring"
            icon={Activity}
            iconColor="bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
          />
          <StatCard
            title="Attendance records"
            value={data.attendance_records}
            href="/admin/attendance"
            icon={ClipboardList}
            iconColor="bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300"
          />
          <StatCard
            title="Unknown incidents"
            value={data.unknown_incidents}
            href="/admin/monitoring/incidents"
            icon={AlertTriangle}
            iconColor="bg-red-100 text-red-500 dark:bg-red-900/40 dark:text-red-300"
          />
        </div>
      )}

      {/* ── Middle row ── */}
      <div className="grid gap-4 lg:grid-cols-2">

        {/* Attendance today */}
        <SectionCard
          title="Attendance today"
          icon={GraduationCap}
          action={
            <Link
              href="/admin/attendance"
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            >
              Full report <ChevronRight className="h-3 w-3" />
            </Link>
          }
        >
          {isLoading && !data ? (
            <div className="h-28 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800" />
          ) : today ? (
            <div className="space-y-3">
              <AttBar
                label="Present"
                count={today.present}
                total={todayTotal}
                color="bg-emerald-500"
                textColor="text-emerald-600 dark:text-emerald-400"
              />
              <AttBar
                label="Late"
                count={today.late}
                total={todayTotal}
                color="bg-amber-400"
                textColor="text-amber-600 dark:text-amber-400"
              />
              <AttBar
                label="Absent"
                count={today.absent}
                total={todayTotal}
                color="bg-red-500"
                textColor="text-red-600 dark:text-red-400"
              />
              <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3 text-xs text-gray-400 dark:border-white/[0.06]">
                <span>Marks today: {fmt(todayTotal)}</span>
                <span>
                  Present rate:{" "}
                  {todayTotal > 0
                    ? Math.round((today.present / todayTotal) * 100)
                    : 0}
                  %
                </span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-400">No data</p>
          )}
        </SectionCard>

        {/* Camera status */}
        <SectionCard
          title="Camera status"
          icon={Camera}
          action={
            <Link
              href="/admin/monitoring"
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            >
              Live monitor <ChevronRight className="h-3 w-3" />
            </Link>
          }
        >
          {isLoading && !data ? (
            <div className="h-28 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800" />
          ) : cameras.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No cameras yet. Open{" "}
              <Link href="/admin/monitoring" className="text-brand-600 underline dark:text-brand-400">
                Live Monitor
              </Link>{" "}
              to add one.
            </p>
          ) : (
            <>
              <div className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                {cameras.map((cam) => (
                  <CameraRow key={cam.id} {...cam} />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-4 border-t border-gray-100 pt-3 text-xs text-gray-400 dark:border-white/[0.06]">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {liveCams} live
                </span>
                <span className="text-amber-600 dark:text-amber-400">
                  {cameras.filter((c) => c.status === "idle").length} idle
                </span>
                {errorCams > 0 && (
                  <span className="text-red-500 dark:text-red-400">
                    {errorCams} error
                  </span>
                )}
                <span>{cameras.length} total</span>
              </div>
            </>
          )}
        </SectionCard>
      </div>

      {/* ── Bottom row ── */}
      <div className="grid gap-4 lg:grid-cols-2">

        {/* Recent activity */}
        <SectionCard title="Recent activity" icon={Clock}>
          {isLoading && !data ? (
            <div className="h-28 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800" />
          ) : activity.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No recent events yet (attendance, incidents, enrollments, or live sessions).
            </p>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-white/[0.05]">
              {activity.map((item) => (
                <ActivityItem
                  key={`${item.at}-${item.text}`}
                  initials={item.initials}
                  avatarColor={
                    ACTIVITY_AVATAR[item.color_key] ?? ACTIVITY_AVATAR.attendance
                  }
                  text={item.text}
                  time={relTime(item.at)}
                />
              ))}
            </div>
          )}
        </SectionCard>

        {/* Quick actions */}
        <SectionCard title="Quick actions" icon={TrendingUp}>
          <div className="grid grid-cols-2 gap-3">
            {[
              {
                href: "/admin/students/new",
                icon: Users,
                label: "Add student",
                color:
                  "bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-900/20 dark:text-violet-300 dark:hover:bg-violet-900/30",
              },
              {
                href: "/admin/teachers/new",
                icon: GraduationCap,
                label: "Add teacher",
                color:
                  "bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-900/20 dark:text-sky-300 dark:hover:bg-sky-900/30",
              },
              {
                href: "/admin/monitoring",
                icon: Video,
                label: "Live monitor",
                color:
                  "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-300 dark:hover:bg-emerald-900/30",
              },
              {
                href: "/admin/attendance",
                icon: ClipboardList,
                label: "Attendance",
                color:
                  "bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-300 dark:hover:bg-amber-900/30",
              },
              {
                href: "/admin/monitoring/incidents",
                icon: AlertTriangle,
                label: "Unknown reports",
                color:
                  "bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-300 dark:hover:bg-red-900/30",
              },
              {
                href: "/admin/reports",
                icon: FileText,
                label: "Reports",
                color:
                  "bg-gray-50 text-gray-700 hover:bg-gray-100 dark:bg-white/[0.04] dark:text-gray-300 dark:hover:bg-white/[0.08]",
              },
              {
                href: "/admin/courses-sections",
                icon: Library,
                label: "Courses & sections",
                color:
                  "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-300 dark:hover:bg-indigo-900/30",
              },
            ].map(({ href, icon: Icon, label, color }) => (
              <Link
                key={`${href}-${label}`}
                href={href}
                className={`flex items-center gap-3 rounded-lg px-4 py-3.5 text-sm font-medium transition ${color}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </Link>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
