"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowLeft, BookOpen, CheckCircle2, XCircle, Clock, TrendingUp, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { Student } from "@/lib/types";

// ─── Types ───────────────────────────────────────────────────────────────────

interface SubjectAttendance {
  subject: string;
  section_label: string;
  teacher_name?: string;
  total: number;
  present: number;
  absent: number;
  late: number;
  percentage: number;
}

interface AttendanceReport {
  student_id: number;
  totals: { total: number; present: number; absent: number; late: number };
  attendance_percentage: number;
  by_subject?: SubjectAttendance[];
  sources?: {
    manual_sessions: { total: number; present: number; absent: number; late: number };
    face_lectures_finalized: { total: number; present: number; absent: number };
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function pctColor(pct: number) {
  if (pct >= 75) return "text-emerald-400";
  if (pct >= 60) return "text-amber-400";
  return "text-red-400";
}

function pctBarColor(pct: number) {
  if (pct >= 75) return "bg-emerald-500";
  if (pct >= 60) return "bg-amber-400";
  return "bg-red-500";
}

function statusBadge(pct: number) {
  if (pct >= 75)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-400 ring-1 ring-emerald-500/20">
        <CheckCircle2 className="h-3 w-3" /> Good
      </span>
    );
  if (pct >= 60)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-400 ring-1 ring-amber-500/20">
        <AlertCircle className="h-3 w-3" /> Warning
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-medium text-red-400 ring-1 ring-red-500/20">
      <XCircle className="h-3 w-3" /> Low
    </span>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatPill({
                    label,
                    value,
                    color,
                  }: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] px-5 py-4">
      <span className={`text-2xl font-bold tabular-nums ${color}`}>{value}</span>
      <span className="text-xs text-gray-500">{label}</span>
    </div>
  );
}

function SubjectCard({ s }: { s: SubjectAttendance }) {
  const pct = s.percentage;
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-5 transition hover:border-white/[0.12] hover:bg-white/[0.05]">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 shrink-0 text-sky-400" />
            <h3 className="truncate text-sm font-semibold text-white">{s.subject}</h3>
          </div>
          <p className="mt-0.5 text-xs text-gray-500">
            Section {s.section_label}
            {s.teacher_name ? ` · ${s.teacher_name}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`text-xl font-bold tabular-nums ${pctColor(pct)}`}>
            {pct}%
          </span>
          {statusBadge(pct)}
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className={`h-full rounded-full transition-all ${pctBarColor(pct)}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Stats row */}
      <div className="mt-3 flex items-center gap-4 text-xs">
        <span className="flex items-center gap-1 text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {s.present} present
        </span>
        {s.late > 0 && (
          <span className="flex items-center gap-1 text-amber-400">
            <Clock className="h-3.5 w-3.5" />
            {s.late} late
          </span>
        )}
        <span className="flex items-center gap-1 text-red-400">
          <XCircle className="h-3.5 w-3.5" />
          {s.absent} absent
        </span>
        <span className="ml-auto text-gray-600">{s.total} total</span>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function PortalMyAttendancePage() {
  const user = useAuthStore((s) => s.user);

  const { data: studentResp, isLoading: studentLoading, isError: studentQueryError } = useQuery({
    queryKey: ["me-student", user?.id],
    enabled: !!user && user.role === "student",
    queryFn: async () => {
      try {
        const { data } = await api.get<Student>("/students/me/");
        return data;
      } catch (e: unknown) {
        const ax = e as { response?: { status?: number } };
        if (ax.response?.status === 404) return null;
        throw e;
      }
    },
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ["my-attendance", studentResp?.id],
    enabled: !!studentResp && user?.role === "student",
    queryFn: async () => {
      const { data } = await api.get<AttendanceReport>(
        `/reports/students/${studentResp!.id}/attendance/`,
      );
      return data;
    },
  });

  // ── Not a student ──
  if (user?.role !== "student") {
    return (
      <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-6">
        <p className="text-sm text-gray-400">
          This page is for students. Teachers use{" "}
          <Link href="/portal/classes" className="font-medium text-sky-400 hover:underline">
            Schedule
          </Link>{" "}
          and{" "}
          <Link href="/portal/monitoring" className="font-medium text-sky-400 hover:underline">
            Live Monitor
          </Link>{" "}
          during class.
        </p>
      </div>
    );
  }

  const loading = studentLoading || isLoading;
  const todayTotal = report?.totals.total ?? 0;
  const overallPct = report?.attendance_percentage ?? 0;
  const subjects: SubjectAttendance[] = report?.by_subject ?? [];

  // ── Fallback: if API doesn't return by_subject, synthesise one entry from totals ──
  const displaySubjects: SubjectAttendance[] =
    subjects.length > 0
      ? subjects
      : report
        ? [
          {
            subject: "All subjects (combined)",
            section_label: "—",
            total: report.totals.total,
            present: report.totals.present,
            absent: report.totals.absent,
            late: report.totals.late,
            percentage: report.attendance_percentage,
          },
        ]
        : [];

  return (
    <div className="space-y-6 pb-10">
      {/* Back */}
      <Link
        href="/portal"
        className="inline-flex items-center gap-1.5 text-sm text-gray-500 transition hover:text-gray-200"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to home
      </Link>

      {/* Title */}
      <div>
        <h1 className="text-2xl font-bold text-white">My Attendance</h1>
        <p className="mt-0.5 text-sm text-gray-500">
          Your attendance breakdown across all enrolled subjects
        </p>
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-white/[0.05]" />
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-36 animate-pulse rounded-xl bg-white/[0.05]" />
            ))}
          </div>
        </div>
      )}

      {/* Error states */}
      {!loading && studentQueryError && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-5 text-sm text-red-400">
          Could not reach the server. Try again in a moment.
        </div>
      )}

      {!loading && !studentQueryError && !studentResp && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-5 text-sm text-amber-400">
          No student profile is linked to this login.{" "}
          <span className="text-gray-500">
            Signed in as <span className="font-mono">{user?.email}</span>
          </span>
        </div>
      )}

      {/* Content */}
      {!loading && studentResp && report && (
        <>
          {/* Overall summary bar */}
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-widest text-gray-500">
                  Overall attendance
                </p>
                <p className={`mt-1 text-4xl font-bold tabular-nums ${pctColor(overallPct)}`}>
                  {overallPct}%
                </p>
              </div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-gray-600" />
                {statusBadge(overallPct)}
                <span className="text-xs text-gray-600">{todayTotal} total marks</span>
              </div>
            </div>
            {/* Overall bar */}
            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className={`h-full rounded-full transition-all duration-700 ${pctBarColor(overallPct)}`}
                style={{ width: `${overallPct}%` }}
              />
            </div>
            {/* Threshold marker */}
            <div className="relative mt-1">
              <div
                className="absolute h-2 w-px bg-amber-400/60"
                style={{ left: "75%" }}
              />
              <p
                className="absolute text-[10px] text-amber-400/70"
                style={{ left: "calc(75% + 4px)" }}
              >
                75% min
              </p>
            </div>
          </div>

          {/* Stat pills */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatPill label="Present" value={report.totals.present} color="text-emerald-400" />
            <StatPill label="Late" value={report.totals.late} color="text-amber-400" />
            <StatPill label="Absent" value={report.totals.absent} color="text-red-400" />
            <StatPill label="Total" value={report.totals.total} color="text-white" />
          </div>

          {/* Per-subject cards */}
          {displaySubjects.length > 0 ? (
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-gray-500">
                By Subject ({displaySubjects.length})
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {displaySubjects
                  .sort((a, b) => a.percentage - b.percentage) // worst first so student notices
                  .map((s) => (
                    <SubjectCard key={`${s.subject}-${s.section_label}`} s={s} />
                  ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-8 text-center text-sm text-gray-500">
              No attendance records found yet.
            </div>
          )}

          {/* Sources breakdown (if available) */}
          {report.sources &&
            (report.sources.manual_sessions.total > 0 ||
              report.sources.face_lectures_finalized.total > 0) && (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-5">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-gray-500">
                  Source breakdown
                </h2>
                <div className="space-y-2 text-sm">
                  {report.sources.manual_sessions.total > 0 && (
                    <div className="flex items-center justify-between rounded-lg bg-white/[0.03] px-4 py-2.5">
                      <span className="text-gray-400">Manual sessions</span>
                      <span className="tabular-nums text-white">
                        {report.sources.manual_sessions.present} present ·{" "}
                        {report.sources.manual_sessions.absent} absent ·{" "}
                        {report.sources.manual_sessions.late} late
                        <span className="ml-2 text-gray-600">
                          ({report.sources.manual_sessions.total} total)
                        </span>
                      </span>
                    </div>
                  )}
                  {report.sources.face_lectures_finalized.total > 0 && (
                    <div className="flex items-center justify-between rounded-lg bg-white/[0.03] px-4 py-2.5">
                      <span className="text-gray-400">Face lecture (finalized)</span>
                      <span className="tabular-nums text-white">
                        {report.sources.face_lectures_finalized.present} present ·{" "}
                        {report.sources.face_lectures_finalized.absent} absent
                        <span className="ml-2 text-gray-600">
                          ({report.sources.face_lectures_finalized.total} classes)
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

          {/* Profile footer */}
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-5">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-gray-500">
              Profile
            </h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
              {[
                { label: "Roll #", value: studentResp.roll_number, mono: true },
                { label: "Program", value: studentResp.program || "—" },
                { label: "Department", value: studentResp.department || "—" },
                {
                  label: "Batch",
                  value: studentResp.batch_year
                    ? `${studentResp.season}${String(studentResp.batch_year).slice(-2)}`
                    : "—",
                },
                { label: "Semester", value: String(studentResp.semester ?? "—") },
                {
                  label: "Face enrolled",
                  value: studentResp.is_face_enrolled ? "Yes" : "No",
                },
              ].map(({ label, value, mono }) => (
                <div key={label}>
                  <dt className="text-xs text-gray-500">{label}</dt>
                  <dd className={`mt-0.5 font-medium text-gray-200 ${mono ? "font-mono text-xs" : ""}`}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      )}
    </div>
  );
}
