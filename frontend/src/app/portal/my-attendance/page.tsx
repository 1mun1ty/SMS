"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import type { Student } from "@/lib/types";

interface AttendanceReport {
  student_id: number;
  totals: { total: number; present: number; absent: number; late: number };
  attendance_percentage: number;
  sources?: {
    manual_sessions: {
      total: number;
      present: number;
      absent: number;
      late: number;
    };
    face_lectures_finalized: {
      total: number;
      present: number;
      absent: number;
    };
  };
}

export default function PortalMyAttendancePage() {
  const user = useAuthStore((s) => s.user);

  const {
    data: studentResp,
    isLoading: studentLoading,
    isError: studentQueryError,
  } = useQuery({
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

  if (user?.role !== "student") {
    return (
      <div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          This page is for students. Teachers use{" "}
          <Link href="/portal/classes" className="font-medium text-brand-600 hover:underline">
            Schedule
          </Link>{" "}
          (open a class for roster and face session) and{" "}
          <Link href="/portal/monitoring" className="font-medium text-brand-600 hover:underline">
            Live Monitor
          </Link>{" "}
          during class.
        </p>
      </div>
    );
  }

  return (
    <div>
      <Link
        href="/portal"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
        Back to home
      </Link>

      <h1 className="text-2xl font-bold">My attendance</h1>
      <p className="text-sm text-gray-500">
        Combines manual attendance marks and finalized face-lecture sessions — loaded only on this
        page.
      </p>

      {studentLoading ? (
        <div className="mt-8 card">
          <p className="text-sm text-gray-500">Loading your profile…</p>
        </div>
      ) : studentQueryError ? (
        <div className="mt-8 card">
          <p className="text-sm text-gray-500">
            Could not reach the server or load your student profile. Try again in a moment.
          </p>
        </div>
      ) : !studentResp ? (
        <div className="mt-8 card space-y-2">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            No student profile is linked to this login. Face attendance and manual marks still exist
            in the database for your roll number, but the portal needs your user account attached to a{" "}
            <strong>Student</strong> row (Admin → Students → your account as User).
          </p>
          <p className="text-xs text-gray-500">
            Signed in as <span className="font-mono">{user?.email}</span>
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="card">
              <div className="text-sm text-gray-500">Attendance %</div>
              <div className="mt-2 text-3xl font-bold text-brand-600">
                {isLoading ? "…" : `${report?.attendance_percentage ?? 0}%`}
              </div>
            </div>
            <div className="card">
              <div className="text-sm text-gray-500">Present</div>
              <div className="mt-2 text-3xl font-bold text-emerald-600">
                {report?.totals.present ?? 0}
              </div>
            </div>
            <div className="card">
              <div className="text-sm text-gray-500">Late</div>
              <div className="mt-2 text-3xl font-bold text-amber-600">
                {report?.totals.late ?? 0}
              </div>
            </div>
            <div className="card">
              <div className="text-sm text-gray-500">Absent</div>
              <div className="mt-2 text-3xl font-bold text-red-600">
                {report?.totals.absent ?? 0}
              </div>
            </div>
          </div>

          {report?.sources &&
          (report.sources.manual_sessions.total > 0 ||
            report.sources.face_lectures_finalized.total > 0) ? (
            <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50/80 px-4 py-3 text-sm dark:border-gray-700 dark:bg-gray-900/40">
              <p className="font-medium text-gray-700 dark:text-gray-200">Breakdown</p>
              <ul className="mt-2 list-inside list-disc text-gray-600 dark:text-gray-400">
                {report.sources.manual_sessions.total > 0 ? (
                  <li>
                    Manual sessions: {report.sources.manual_sessions.present} present,{" "}
                    {report.sources.manual_sessions.absent} absent,{" "}
                    {report.sources.manual_sessions.late} late (
                    {report.sources.manual_sessions.total} total)
                  </li>
                ) : null}
                {report.sources.face_lectures_finalized.total > 0 ? (
                  <li>
                    Face lecture (finalized): {report.sources.face_lectures_finalized.present}{" "}
                    present, {report.sources.face_lectures_finalized.absent} absent (
                    {report.sources.face_lectures_finalized.total} classes)
                  </li>
                ) : null}
              </ul>
            </div>
          ) : null}

          <div className="mt-8 card">
            <h2 className="text-lg font-semibold">Profile</h2>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-gray-500">Roll #</dt>
                <dd className="font-mono">{studentResp.roll_number}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Program</dt>
                <dd>{studentResp.program || "—"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Department</dt>
                <dd>{studentResp.department || "—"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Batch</dt>
                <dd>
                  {studentResp.batch_year
                    ? `${studentResp.season}${String(studentResp.batch_year).slice(-2)}`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">Semester</dt>
                <dd>{studentResp.semester ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Face enrolled</dt>
                <dd>{studentResp.is_face_enrolled ? "Yes" : "No"}</dd>
              </div>
            </dl>
          </div>
        </>
      )}
    </div>
  );
}
